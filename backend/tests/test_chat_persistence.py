import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

from fastapi import HTTPException
from starlette.requests import Request

from app.routers import chat


REPORT_ID = "report-1"
USER_ID = "user-1"
OTHER_USER_ID = "user-2"
TURN_ID = "00000000-0000-0000-0000-000000000001"


class SupabaseTableDouble:
    def __init__(self, responses=None):
        self.responses = list(responses or [])
        self.filters = []
        self.operations = []
        self.insert = Mock(return_value=self)
        self.upsert = Mock(return_value=self)
        self.update = Mock(return_value=self)

    def select(self, *_args):
        self.operations.append(("select", _args))
        return self

    def eq(self, field, value):
        self.filters.append((field, value))
        return self

    def limit(self, value):
        self.operations.append(("limit", value))
        return self

    def order(self, field, **kwargs):
        self.operations.append(("order", field, kwargs))
        return self

    def execute(self):
        data = self.responses.pop(0) if self.responses else []
        return SimpleNamespace(data=data)


class SupabaseDouble:
    def __init__(self, table):
        self._table = table

    def table(self, _name):
        return self._table


class TestChatPersistence(unittest.TestCase):
    @staticmethod
    def _request() -> Request:
        return Request({
            "type": "http",
            "method": "POST",
            "path": "/chat/",
            "headers": [],
        })

    def test_successful_turn_persists_question_and_answer_atomically(self):
        table = SupabaseTableDouble()
        with patch.object(
            chat, "get_supabase_admin", return_value=SupabaseDouble(table)
        ):
            chat._persist_chat_turn(
                USER_ID,
                REPORT_ID,
                TURN_ID,
                "How is retention changing?",
                "Retention is improving.",
            )

        payload = table.upsert.call_args.args[0]
        options = table.upsert.call_args.kwargs
        self.assertEqual([row["role"] for row in payload], ["user", "assistant"])
        self.assertEqual({row["report_id"] for row in payload}, {REPORT_ID})
        self.assertEqual({row["user_id"] for row in payload}, {USER_ID})
        self.assertEqual({row["turn_id"] for row in payload}, {TURN_ID})
        self.assertEqual(
            options["on_conflict"],
            "user_id,report_id,turn_id,role",
        )
        self.assertTrue(options["ignore_duplicates"])

    def test_history_filters_by_report_and_authenticated_user(self):
        rows = [
            {
                "id": 1,
                "report_id": REPORT_ID,
                "turn_id": TURN_ID,
                "role": "user",
                "content": "Question",
                "saved_to_pdf": False,
            },
            {
                "id": 2,
                "report_id": REPORT_ID,
                "turn_id": TURN_ID,
                "role": "assistant",
                "content": "Answer",
                "saved_to_pdf": True,
            },
        ]
        table = SupabaseTableDouble([[{"id": REPORT_ID}], rows])
        with patch.object(
            chat, "get_supabase_admin", return_value=SupabaseDouble(table)
        ), patch.object(chat, "_require_chat_access", return_value={}):
            result = chat.chat_history(REPORT_ID, USER_ID)

        self.assertEqual(result["messages"], rows)
        self.assertEqual(
            table.filters[:2],
            [("id", REPORT_ID), ("user_id", USER_ID)],
        )
        self.assertEqual(
            table.filters[2:],
            [("report_id", REPORT_ID), ("user_id", USER_ID)],
        )
        self.assertEqual(
            [operation[1] for operation in table.operations if operation[0] == "order"],
            ["created_at", "id"],
        )

    def test_ownership_verification_filters_by_report_and_user(self):
        table = SupabaseTableDouble([[{"id": REPORT_ID}]])
        with patch.object(
            chat, "get_supabase_admin", return_value=SupabaseDouble(table)
        ):
            chat._require_owned_report(USER_ID, REPORT_ID)

        self.assertEqual(
            table.filters,
            [("id", REPORT_ID), ("user_id", USER_ID)],
        )

    def test_cross_user_report_access_is_rejected(self):
        table = SupabaseTableDouble([[]])
        with patch.object(
            chat, "get_supabase_admin", return_value=SupabaseDouble(table)
        ):
            with self.assertRaises(HTTPException) as raised:
                chat._require_owned_report(OTHER_USER_ID, REPORT_ID)

        self.assertEqual(raised.exception.status_code, 404)
        self.assertEqual(
            table.filters,
            [("id", REPORT_ID), ("user_id", OTHER_USER_ID)],
        )

    def test_pdf_update_filters_turn_user_and_assistant_role(self):
        table = SupabaseTableDouble(
            [[{"report_id": REPORT_ID}], [{"id": REPORT_ID}], []]
        )
        with patch.object(
            chat, "get_supabase_admin", return_value=SupabaseDouble(table)
        ), patch.object(chat, "_require_chat_access", return_value={}):
            result = chat.update_saved_to_pdf(
                TURN_ID,
                chat.SavedToPdfRequest(saved_to_pdf=True),
                USER_ID,
            )

        self.assertTrue(result["saved_to_pdf"])
        self.assertEqual(
            table.filters,
            [
                ("turn_id", TURN_ID),
                ("user_id", USER_ID),
                ("role", "assistant"),
                ("id", REPORT_ID),
                ("user_id", USER_ID),
                ("turn_id", TURN_ID),
                ("user_id", USER_ID),
                ("role", "assistant"),
            ],
        )
        table.update.assert_called_once_with({"saved_to_pdf": True})

    def test_user_cannot_modify_another_users_turn(self):
        table = SupabaseTableDouble([[]])
        with patch.object(
            chat, "get_supabase_admin", return_value=SupabaseDouble(table)
        ), patch.object(chat, "_require_chat_access", return_value={}):
            with self.assertRaises(HTTPException) as raised:
                chat.update_saved_to_pdf(
                    TURN_ID,
                    chat.SavedToPdfRequest(saved_to_pdf=True),
                    OTHER_USER_ID,
                )

        self.assertEqual(raised.exception.status_code, 404)
        table.update.assert_not_called()
        self.assertEqual(
            table.filters,
            [
                ("turn_id", TURN_ID),
                ("user_id", OTHER_USER_ID),
                ("role", "assistant"),
            ],
        )

    def test_invalid_turn_uuid_is_rejected(self):
        with self.assertRaises(HTTPException) as raised:
            chat._parse_turn_id("not-a-uuid")

        self.assertEqual(raised.exception.status_code, 400)

    def test_invalid_report_id_is_rejected(self):
        table = SupabaseTableDouble([[]])
        with patch.object(
            chat, "get_supabase_admin", return_value=SupabaseDouble(table)
        ):
            with self.assertRaises(HTTPException) as raised:
                chat._require_owned_report(USER_ID, "deleted-report")

        self.assertEqual(raised.exception.status_code, 404)

    def test_chat_with_report_returns_same_turn_and_report_ids(self):
        with patch.object(chat, "_require_chat_access", return_value={}), \
            patch.object(chat, "_require_owned_report"), \
            patch.object(chat, "chat_with_data", return_value="Answer"), \
            patch.object(chat, "_persist_chat_turn") as persist:
            result = chat.chat(
                self._request(),
                chat.ChatRequest(
                    message="Question",
                    report_id=REPORT_ID,
                    turn_id=TURN_ID,
                ),
                USER_ID,
            )

        self.assertEqual(result.report_id, REPORT_ID)
        self.assertEqual(result.turn_id, TURN_ID)
        persist.assert_called_once_with(
            USER_ID,
            REPORT_ID,
            TURN_ID,
            "Question",
            "Answer",
        )

    def test_chat_without_report_id_remains_backward_compatible(self):
        with patch.object(chat, "_require_chat_access", return_value={}), \
            patch.object(chat, "chat_with_data", return_value="Answer"), \
            patch.object(chat, "_persist_chat_turn") as persist:
            result = chat.chat(
            self._request(),
                chat.ChatRequest(message="Question"),
                USER_ID,
            )

        self.assertEqual(result.report_id, None)
        self.assertEqual(result.turn_id, None)
        persist.assert_not_called()

    def test_chat_persistence_failure_is_reported(self):
        with patch.object(chat, "_require_chat_access", return_value={}), \
            patch.object(chat, "_require_owned_report"), \
            patch.object(chat, "chat_with_data", return_value="Answer"), \
            patch.object(chat, "_persist_chat_turn", side_effect=RuntimeError("db down")):
            with self.assertRaises(HTTPException) as raised:
                chat.chat(
                    self._request(),
                    chat.ChatRequest(
                        message="Question",
                        report_id=REPORT_ID,
                        turn_id=TURN_ID,
                    ),
                    USER_ID,
                )

        self.assertEqual(raised.exception.status_code, 500)
        self.assertEqual(
            raised.exception.detail,
            "Unable to save Copilot conversation.",
        )


if __name__ == "__main__":
    unittest.main()
