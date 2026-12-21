-- Refuse rollback while email-free accounts exist. Restore by forward migration instead.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM account WHERE normalized_email IS NULL) THEN
    RAISE EXCEPTION 'Cannot roll back username auth with email-free accounts';
  END IF;
END $$;
ALTER TABLE account DROP CONSTRAINT account_email_verification_consistency;
UPDATE account SET verification_state='VERIFIED' WHERE verification_state='NOT_REQUIRED';
ALTER TABLE account DROP CONSTRAINT account_verification_state_check;
ALTER TABLE account ADD CONSTRAINT account_verification_state_check CHECK (verification_state IN ('PENDING','VERIFIED'));
ALTER TABLE account ALTER COLUMN normalized_email SET NOT NULL;
DROP INDEX account_username_unique;
ALTER TABLE account DROP COLUMN username;
