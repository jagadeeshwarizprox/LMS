# 4. Verification checklist

Run after every environment's first deploy and after the production cut-over. Tick each line; a failed line points at the component in brackets.

## Automated

- [ ] `scripts/smoke-test.sh <env>` passes: shell 200, deep link 200, `/api/health` 200 via CloudFront and direct, protected route 401, HTTP→HTTPS 301, ECS running = desired = 1. *[CloudFront, ALB, ECS]*
- [ ] `terraform plan` in the environment folder shows **no changes** (what runs is what is in Git). *[Terraform]*
- [ ] The two ACM certificates show *Issued*; `curl -vI https://<site>` shows the certificate for your hostname, TLS 1.2+. *[ACM, Route 53]*

## Login and authentication

- [ ] Super admin signs in at `/staff` with the bootstrap credentials and is forced to change the password. *[API, Mongo, JWT_SECRET]*
- [ ] A wrong password 5 times locks the account for 15 minutes (login guard). *[API in-memory state, X-Forwarded-For]*
- [ ] Signing in from a second browser ends the first session ("one live session"). *[Sessions in Mongo]*
- [ ] Device limit: a 4th device for a learner is refused. *[X-Device-Id passes through CloudFront]*
- [ ] Password reset mail: with `MAIL_ENABLED=false` it appears in Admin → Mail log; with `true` it arrives. *[SMTP via NAT]*

## Dashboards by role

- [ ] Super admin: Modules, Chapters, Topics, Feature toggles, Settings load; "Open module" and chapter rename work. *[API]*
- [ ] Admin: Register, Import sheet (preview shows the learner rows), Live board, Mail log, Anomalies. *[API, file upload path]*
- [ ] Mentor: Mentor home with today's sessions and booked names, Slots, Schedules (edit keeps booked slots), Held dialog, Learner record tabs. *[API]*
- [ ] Learner: dashboard, this week, roadmap, chapter page, teach-back, quiz, assignment upload. *[API]*

## Course and video access

- [ ] After onboarding gates, a learner opens a chapter and the YouTube video plays with the moving watermark (name · email). *[Grant endpoint, video provider]*
- [ ] A second video in another tab is refused (one video at a time). *[VideoAccessLog]*
- [ ] Mentor uploads a session recording (test with a file over 100 MB; prod with a real 300–500 MB one): the upload completes, the recording is listed, and **seeking** in the player works. *[CloudFront 64 GB body, ALB 600 s idle, Spring 530 MB, EFS range streaming]*
- [ ] After `scripts/deploy-api.sh` runs again, the same recording still plays (files survive a redeploy). *[EFS]*

## Files and datasets

- [ ] Add a Notes PDF, a Code `.ipynb` and a Dataset `.csv` to a topic; each downloads with the right name and type; a mismatched kind is refused with the 400 message. *[FileService on EFS]*
- [ ] Learner assignment upload (≤ 25 MB) and mentor download. *[EFS]*
- [ ] Content sheet: upload an Excel sheet, or sync a Google Sheet link; linked files are fetched (needs outbound internet). *[NAT gateway, LinkFetcher]*
- [ ] After the data move: a file uploaded on Railway before the move opens on AWS (storage key = filename on disk). *[Migration]*

## Database connectivity

- [ ] API log on start shows the Mongo connection and index creation without errors (`aws logs tail <group> --since 10m`). *[MONGODB_URI, Atlas allow-list / DocumentDB SG]*
- [ ] Atlas (or DocumentDB) metrics show connections from the NAT IP only; the allow-list has no `0.0.0.0/0` in test/prod. *[Network]*
- [ ] Counts after migration match the Railway source (`migrate-mongo.sh` prints them). *[Migration]*
- [ ] A backup exists: Atlas continuous backup / DocumentDB snapshot, and an EFS recovery point in AWS Backup (prod). *[Backups]*

## AI (prod, `ai_enabled = true`)

- [ ] `/var/log/ollama-setup.log` on the instance ends with "ollama ready" (`aws ssm start-session --target <instance id>`). *[EC2 user data]*
- [ ] A learner's teach-back is scored by the model within 20 s; Admin → AI interactions shows the call. *[OLLAMA_URL, security group]*
- [ ] With the instance stopped, teach-back is held ungraded and the UI explains, nothing errors. *[Fallback]*

## Existing functionality and background jobs

- [ ] The next morning: schedules generated (01:15), anomaly report (02:30), mentor cover (00:05), login guard sweep (03:40) appear once each in the log, not twice. *[Single task]*
- [ ] Learner progress and at-risk flags match what Railway showed for the same accounts. *[Data]*

## Logs and error handling

- [ ] `aws logs tail` shows request logs; an induced error (open `/api/learner/dashboard` with an expired token) returns JSON 401, not a stack trace page. *[API]*
- [ ] The `…-api-error-lines` and `…-api-no-healthy-task` alarms are in state *OK*; the SNS subscription email was confirmed (check the inbox for the "Confirm subscription" mail). *[CloudWatch, SNS]*
- [ ] Stop the task once (`aws ecs update-service --desired-count 0`), confirm the "no healthy task" alarm mails within ~3 minutes, set it back to 1. *[Alarms]*
- [ ] Budget: the AWS Budgets page shows the environment's budget and your email. *[Budgets]*

## Sign-off

| Environment | Date | Checked by | Result |
|---|---|---|---|
| dev | | | |
| test | | | |
| prod | | | |
