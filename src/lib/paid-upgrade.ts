import type { SupabaseClient } from "@supabase/supabase-js";
import { FREE_TIER } from "@/lib/mining";

export async function hasPaidUpgradePlan(supabase: SupabaseClient, userId: string) {
  const { data, error } = await supabase
    .schema("public")
    .from("booster_activations")
    .select("id")
    .eq("user_id", userId)
    .neq("tier", FREE_TIER)
    .limit(1)
    .maybeSingle();

  return { hasPaidPlan: Boolean(data), error };
}
