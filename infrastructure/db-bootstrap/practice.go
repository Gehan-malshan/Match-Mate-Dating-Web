package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/secretsmanager"
	"github.com/jackc/pgx/v5"
)

type practiceSet struct {
	Events []struct {
		Name, City, Description string
		Capacity, Days          int
	}
	Profiles []struct{ Nickname, City, Interest string }
}

func fixtures() (practiceSet, error) {
	var set practiceSet
	b, err := os.ReadFile("../../frontend/apps/web/src/practice.json")
	if err != nil {
		return set, err
	}
	if json.Unmarshal(b, &set) != nil || len(set.Events) != 6 || len(set.Profiles) != 20 {
		return set, errors.New("invalid practice fixtures")
	}
	for _, e := range set.Events {
		if e.Name == "" || e.Capacity < 5 || e.Days < 2 {
			return set, errors.New("invalid practice event")
		}
	}
	for _, p := range set.Profiles {
		if p.Nickname == "" || p.Interest == "" {
			return set, errors.New("invalid practice profile")
		}
	}
	return set, nil
}

func fixtureID(group, index int) string {
	return fmt.Sprintf("fbac%04d-0000-4000-8000-%012d", group, index+1)
}

// The operator passes only scalar IDs between isolated transactions. A restart
// may observe a completed service, but never edits any pre-existing rows.
func seedPractice(ctx context.Context, sm *secretsmanager.Client, port int) error {
	set, err := fixtures()
	if err != nil {
		return err
	}
	var owner string
	for _, service := range []string{"account", "event", "booking"} {
		got, err := sm.GetSecretValue(ctx, &secretsmanager.GetSecretValueInput{SecretId: aws.String("matchmate/staging/" + service + "/database/migrate")})
		if err != nil {
			return err
		}
		var c credential
		if json.Unmarshal([]byte(aws.ToString(got.SecretString)), &c) != nil || c.Database != "matchmate_"+service || c.Username != "mm_"+service+"_migrate" || c.Host != os.Getenv("DB_HOST") {
			return errors.New("unexpected staging identity")
		}
		conn, err := connect(ctx, "127.0.0.1", port, c.Database, c.Username, c.Password)
		if err != nil {
			return err
		}
		err = pgx.BeginTxFunc(ctx, conn, pgx.TxOptions{IsoLevel: pgx.Serializable}, func(tx pgx.Tx) error {
			return seedService(ctx, tx, service, set, &owner)
		})
		conn.Close(ctx)
		if err != nil {
			return fmt.Errorf("%s practice initialization: %w", service, err)
		}
	}
	return nil
}

func seedService(ctx context.Context, tx pgx.Tx, service string, set practiceSet, owner *string) error {
	var check string
	switch service {
	case "account":
		if err := tx.QueryRow(ctx, `SELECT a.account_id::text FROM account a JOIN role_assignment r USING(account_id) WHERE a.username='admin' AND r.role='admin' AND r.revoked_at IS NULL`).Scan(owner); err != nil {
			return err
		}
		check = `SELECT count(*),count(*) FILTER(WHERE account_id::text LIKE 'fbac0001-%') FROM account WHERE username<>'admin'`
	case "event":
		check = `SELECT count(*),count(*) FILTER(WHERE event_id::text LIKE 'fbac0002-%') FROM event`
	case "booking":
		check = `SELECT count(*),count(*) FILTER(WHERE id::text LIKE 'fbac0003-%') FROM booking`
	default:
		return errors.New("unknown service")
	}
	var total, seeded int
	if err := tx.QueryRow(ctx, check).Scan(&total, &seeded); err != nil {
		return err
	}
	if total != 0 {
		if total == seeded && total == map[string]int{"account": 20, "event": 6, "booking": 20}[service] {
			return nil
		}
		return errors.New("refusing to seed a non-empty database")
	}
	exec := func(query string, args ...any) error { _, err := tx.Exec(ctx, query, args...); return err }
	if service == "account" {
		for i, p := range set.Profiles {
			id := fixtureID(1, i)
			// Discovery requires VERIFIED. Only these synthetic, credential-free
			// profiles use the reserved .invalid domain. No mail or consent is generated.
			if err := exec(`INSERT INTO account(account_id,username,normalized_email,status,verification_state,created_at,updated_at) VALUES($1,$2,$3,'ACTIVE','VERIFIED',now(),now())`, id, fmt.Sprintf("practice_%02d", i+1), id+"@practice.invalid"); err != nil {
				return err
			}
			if err := exec(`INSERT INTO profile(account_id,nickname,date_of_birth,broad_location,bio,visibility,approval_state,version,updated_at) VALUES($1,$2,make_date(1990+$3::int,4,12),$4,$5,'COMMUNITY','APPROVED',1,now())`, id, p.Nickname, i%10, p.City, "Fictional practice profile · "+p.Interest); err != nil {
				return err
			}
			if err := exec(`INSERT INTO profile_interest(account_id,interest) VALUES($1,$2)`, id, p.Interest); err != nil {
				return err
			}
			if err := exec(`INSERT INTO role_assignment(account_id,role,granted_at) VALUES($1,'member',now())`, id); err != nil {
				return err
			}
		}
	}
	if service == "event" {
		for i, e := range set.Events {
			if err := exec(`INSERT INTO event(event_id,organizer_id,name,description,venue_name,broad_location,venue_time_zone,starts_at,ends_at,registration_opens_at,registration_closes_at,price,currency,configured_capacity,matching_ruleset_version,status,created_at,updated_at,payment_options)
    SELECT $1,$2,$3,$4,'Practice venue',$5,'Asia/Colombo',start_time,start_time+interval '2 hours',now()-interval '1 hour',start_time-interval '1 day',0,'LKR',$6,'practice-v1','REGISTRATION_OPEN',now(),now(),'AT_VENUE'
    FROM (SELECT now()+make_interval(days => $7::int) AS start_time) schedule`, fixtureID(2, i), *owner, e.Name, "Practice only, no meetup. "+e.Description, e.City+" (practice only, no meetup)", e.Capacity, e.Days); err != nil {
				return err
			}
		}
	}
	if service == "booking" {
		for i, e := range set.Events {
			id := fixtureID(2, i)
			count := 0
			for j := i; j < len(set.Profiles); j += len(set.Events) {
				if err := exec(`INSERT INTO booking(id,account_id,event_id,state,amount,currency,policy_version,expires_at,created_at,confirmed_at,payment_method) VALUES($1,$2,$3,'CONFIRMED',0,'LKR',1,now()+interval '15 minutes',now(),now(),'AT_VENUE')`, fixtureID(3, j), fixtureID(1, j), id); err != nil {
					return err
				}
				count++
			}
			if err := exec(`INSERT INTO capacity_allocation(event_id,configured_capacity,policy_version,confirmed_count) VALUES($1,$2,1,$3)`, id, e.Capacity, count); err != nil {
				return err
			}
		}
	}
	return nil
}
