// send-subscription-reminders: run once a day by a pg_cron job (see README).
//
// Two jobs in one pass, both scoped to status in ('active', 'to_cancel') —
// a subscription flagged "to_cancel" hasn't actually been cancelled yet, so
// it still renews and still needs reminders until the user acts on it:
//
// 1. Roll forward any next_billing_date that's already in the past, so a
//    missed cron run or an old date doesn't leave the subscription stuck.
// 2. Push a reminder to every device the owner has opted in from, for any
//    subscription whose next_billing_date is exactly reminder_days_before
//    days away (fires once per cycle, the day the countdown hits that mark).
//
// Uses the service_role key (auto-injected into every Edge Function's env
// by Supabase) to read across all users — this function never runs with a
// user's session, so it must bypass RLS deliberately, not accidentally.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY")!;
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY")!;
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") || "mailto:no-reply@example.com";

webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

function addCycle(dateStr: string, cycle: string): string | null {
  const d = new Date(dateStr + "T00:00:00Z");
  if (cycle === "weekly") d.setUTCDate(d.getUTCDate() + 7);
  else if (cycle === "monthly") d.setUTCMonth(d.getUTCMonth() + 1);
  else if (cycle === "yearly") d.setUTCFullYear(d.getUTCFullYear() + 1);
  else return null; // 'custom' — no known interval, leave it to the user
  return d.toISOString().slice(0, 10);
}

Deno.serve(async (_req: Request) => {
  const sb = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const today = new Date().toISOString().slice(0, 10);
  const log: string[] = [];

  const { data: subs, error } = await sb
    .from("subscriptions")
    .select("*")
    .in("status", ["active", "to_cancel"])
    .not("next_billing_date", "is", null);

  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });

  // 1. Roll forward anything overdue.
  for (const sub of subs || []) {
    let next = sub.next_billing_date as string;
    let rolled = false;
    let guard = 0;
    while (next < today && guard < 24) {
      const advanced = addCycle(next, sub.billing_cycle);
      if (!advanced) break;
      next = advanced;
      rolled = true;
      guard++;
    }
    if (rolled) {
      await sb.from("subscriptions").update({ next_billing_date: next }).eq("id", sub.id);
      sub.next_billing_date = next;
      log.push(`rolled ${sub.id} -> ${next}`);
    }
  }

  // 2. Send reminders for anything due today.
  const due = (subs || []).filter((sub: any) => {
    const days = Math.round(
      (new Date(sub.next_billing_date + "T00:00:00Z").getTime() - new Date(today + "T00:00:00Z").getTime()) /
        86400000,
    );
    return days === (sub.reminder_days_before ?? 3);
  });

  for (const sub of due) {
    const { data: pushSubs } = await sb.from("push_subscriptions").select("*").eq("user_id", sub.user_id);
    if (!pushSubs || pushSubs.length === 0) continue;

    const payload = JSON.stringify({
      title: `${sub.name} renews in ${sub.reminder_days_before} day${sub.reminder_days_before === 1 ? "" : "s"}`,
      body: `${sub.currency} ${sub.cost} on ${sub.next_billing_date}${sub.status === "to_cancel" ? " — you flagged this to cancel" : ""}`,
    });

    for (const ps of pushSubs) {
      try {
        await webpush.sendNotification(
          { endpoint: ps.endpoint, keys: { p256dh: ps.p256dh, auth: ps.auth_key } },
          payload,
        );
        log.push(`notified ${sub.id} -> ${ps.id}`);
      } catch (e: any) {
        if (e.statusCode === 404 || e.statusCode === 410) {
          await sb.from("push_subscriptions").delete().eq("id", ps.id);
          log.push(`pruned dead subscription ${ps.id}`);
        } else {
          log.push(`push error ${ps.id}: ${e.message}`);
        }
      }
    }
  }

  return new Response(JSON.stringify({ ok: true, checked: (subs || []).length, notified: due.length, log }), {
    headers: { "Content-Type": "application/json" },
  });
});
