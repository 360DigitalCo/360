-- Use Vault for the scheduled-mail webhook secret.
-- Keep the secret out of repository SQL, cron command text, and Edge Function source.

DO $migration$
DECLARE
    scheduled_job record;
BEGIN
    FOR scheduled_job IN
        SELECT jobid
        FROM cron.job
        WHERE command ILIKE '%/functions/v1/dispatch-scheduled%'
    LOOP
        PERFORM cron.alter_job(
            job_id := scheduled_job.jobid,
            command := $job$
                SELECT net.http_post(
                    url := 'https://wiswfpfsjiowtrdyqpxy.supabase.co/functions/v1/dispatch-scheduled',
                    headers := jsonb_build_object(
                        'Content-Type', 'application/json',
                        'x-cron-secret', public.get_dispatch_cron_secret()
                    ),
                    body := '{}'::jsonb
                );
            $job$
        );
    END LOOP;
END
$migration$;
