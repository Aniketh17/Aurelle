-- Data fix (Phase 4): onboarding dated budgets from the NEXT payday, so they did not apply to
-- the period the user was already in. Re-date every onboarding-created budget to the earliest
-- opening-balance date (which is always within the current period at setup time), and emit
-- change-log entries so every device pulls the corrected rows. Idempotent.

UPDATE budgets
SET effective_from = (SELECT MIN(date) FROM transactions WHERE kind = 'opening_balance' AND deleted_at IS NULL),
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
    version = version + 1
WHERE created_at = (SELECT onboarding_completed_at FROM settings WHERE id = 'me')
  AND effective_from > (SELECT MIN(date) FROM transactions WHERE kind = 'opening_balance' AND deleted_at IS NULL);

INSERT INTO change_log (table_name, row_id, changed_at)
SELECT 'budgets', id, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM budgets
WHERE created_at = (SELECT onboarding_completed_at FROM settings WHERE id = 'me');
