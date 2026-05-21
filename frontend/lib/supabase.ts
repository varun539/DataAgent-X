import { createClient } from "@supabase/supabase-js";

const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL || "";

const supabaseAnonKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

export const supabase =
  createClient(

    supabaseUrl,

    supabaseAnonKey,

    {
      auth: {

        // 🚀 keeps user logged in
        persistSession: true,

        // 🚀 auto refresh token
        autoRefreshToken: true,

        // 🚀 detects OAuth callback
        detectSessionInUrl: true,

      },
    }
  );