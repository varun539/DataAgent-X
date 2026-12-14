"""
Dedicated single-process worker for scheduled weekly Shopify syncs.
Prevents duplicate cron execution when FastAPI runs with multiple Uvicorn workers.
"""
from __future__ import annotations

import logging
import signal
import time
from dotenv import load_dotenv

load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
)
logger = logging.getLogger("dataagentx.scheduler_worker")

from app.cron.scheduler import start_scheduler, stop_scheduler


def main() -> None:
    running = True

    def _handle_signal(signum, _frame):
        nonlocal running
        logger.info("Received signal %s, shutting down scheduler worker...", signum)
        running = False

    signal.signal(signal.SIGINT, _handle_signal)
    signal.signal(signal.SIGTERM, _handle_signal)

    start_scheduler()
    logger.info("Dedicated scheduler worker running (Weekly sync: Mon 2am UTC)")

    try:
        while running:
            time.sleep(5)
    finally:
        stop_scheduler()
        logger.info("Scheduler worker stopped cleanly.")


if __name__ == "__main__":
    main()
