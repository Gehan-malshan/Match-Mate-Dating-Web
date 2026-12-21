-- Keep legacy email identities while allowing new, email-free accounts.
ALTER TABLE account ADD COLUMN username TEXT;
UPDATE account SET username = 'user_' || replace(account_id::text, '-', '');
WITH first_admin AS (
  SELECT a.account_id FROM account a JOIN role_assignment r USING (account_id)
  WHERE r.role = 'admin' AND r.revoked_at IS NULL
  ORDER BY a.created_at, a.account_id LIMIT 1
)
UPDATE account SET username = 'admin' WHERE account_id IN (SELECT account_id FROM first_admin);
ALTER TABLE account ALTER COLUMN username SET NOT NULL;
CREATE UNIQUE INDEX account_username_unique ON account (username);
ALTER TABLE account ALTER COLUMN normalized_email DROP NOT NULL;
ALTER TABLE account DROP CONSTRAINT account_verification_state_check;
ALTER TABLE account ADD CONSTRAINT account_verification_state_check
  CHECK (verification_state IN ('PENDING','VERIFIED','NOT_REQUIRED'));
ALTER TABLE account ADD CONSTRAINT account_email_verification_consistency
  CHECK (normalized_email IS NOT NULL OR verification_state = 'NOT_REQUIRED' OR status = 'DEACTIVATED');
