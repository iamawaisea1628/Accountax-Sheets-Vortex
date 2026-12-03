# Accountax

Entry sheet (Main and Service), shift closing, summaries, services with a partner portal, editable lists, CSV import and team management. Closings and summaries are all worked out from the entry sheet.

Stack: Next.js 15, Supabase (login and database), Tailwind, Framer Motion. Hosted on Vercel. Nothing runs on your computer.

## 1. Set up Supabase (10 minutes)

1. Create a project at supabase.com and wait for it to finish starting.
2. Open **SQL Editor > New query**, paste the whole of [`supabase/schema.sql`](supabase/schema.sql) and press **Run**. Then open a new query, paste the whole of [`supabase/schema-part-2.sql`](supabase/schema-part-2.sql) and press **Run**. Together they create every table, permission rule, database function and the private `screenshots` storage bucket the app uses.

   Part 2 was rebuilt from the app's code because the original was only ever pasted from a chat. Lines marked `GUESS:` in it are choices the code doesn't pin down. Don't run it on a database that is already in use until it has been compared with what is there.
3. Open **Authentication > Users > Add user > Create new user**. Enter your email and a password, and tick **Auto confirm user**.
4. Make yourself admin. In the SQL Editor run (use your email):

   ```sql
   update public.profiles set role = 'admin' where email = 'YOUR-EMAIL@example.com';
   ```
5. Open **Authentication > Sign In / Providers** and turn **off** "Allow new users to sign up". Only you create accounts.
6. Open **Project Settings > API**. Copy the **Project URL**, the **anon (or publishable) key** and the **service_role key**.

## 2. Put the code on GitHub

1. Unzip the file. Create a new empty repository on github.com.
2. Open the unzipped folder, select everything inside it (not the folder itself) and drag it onto the repository page, then press **Commit changes**.

## 3. Deploy on Vercel

1. In Vercel choose **Add New > Project** and import the GitHub repository.
2. If you linked Supabase to Vercel, these three variables are usually added for you. Check **Settings > Environment Variables**; if any is missing, add it (names exactly as written):

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon / publishable key |
   | `SUPABASE_SERVICE_ROLE_KEY` | service_role key (secret, never share it) |

3. Press **Deploy**, then open the live link and sign in.

## 4. Import this month's data

1. In Google Sheets, open Entry-Main and choose **File > Download > CSV**. Do the same for Entry-Service.
2. In Accountax open **Import CSV**, choose "Main entries" or "Service entries", pick the file, check the preview and press Import.
3. Before importing, Accountax compares the file with the entries already in the sheet for the same dates. Rows that are already there are skipped, and a yellow note tells you how many. Tick "Import the matching rows anyway" only if they really are separate entries.
4. Run the duplicate-protection SQL from the chat once in the Supabase SQL Editor. It makes the database itself refuse a row that was already imported, for example after a double click.

CSV columns: Date, Account Name, Customer Name, Amount, Status, Office, Shift, Manager, Group, Remarks. Dates like `31-Oct-2026` and amounts like `$106.87` or `-$159.22` are understood.

## Chime and Stripe

Accountax keeps two sheets side by side: **Chime** and **Stripe**. The switch in the top bar picks which one every page shows. Admins also get **All**, which shows Chime and Stripe together (read only on the entry sheet, plus a "Method" grouping on Summaries).

- **Team:** when the admin adds a manager, they tick Chime, Stripe or both. The Access chips in the team table change it later. A manager only sees and edits entries of the sheets they were given (the database enforces this too).
- **Lists:** Chime Lists and Stripe Lists are separate. The same name can exist in both.
- **Entry sheet:** Stripe rows have an Order Number and no Group (the Account Name is the Stripe account). Saving a Stripe order number that is already on the sheet asks first.
- **Shift closing:** Chime only. Stripe has no shift closing.
- **Balances:** Deposit, Redeem and Balance (Deposit − Redeem) per Main office and per Service office, for a month and for one date and shift, like the Balance tab of the sheets.
- **Import:** pick the sheet (Chime or Stripe). Stripe CSV columns: Date, Account Name, Order Number, Customer Name, Amount, Status, Shift, Office, Manager, Remarks.

The database update for this (the "Stripe SQL") is sent in the chat. Run it once in the Supabase SQL Editor before using this version. Everything already in the app becomes Chime.

## Who can do what

- **Admin:** sees and edits everything, imports CSV, creates and removes managers.
- **Manager:** sees all entries, adds entries, and edits or deletes only their own. Saves shift closings, adds and hides list items, and marks service screenshots as entered or rejected.
- **Service:** an outside service partner. Signs in at the same address and lands on the portal, where they see only their own figures and Service-sheet entries, send deposit screenshots, and request commission withdrawals up to what is available. Created by the admin on the Team page and linked to a service on the Services page.

Only the admin deletes list items, edits services, and approves or pays withdrawals.

Dropdown values: statuses are in `lib/types.ts`. Accounts, main offices, service offices, shifts and groups are managed on the **Lists** page, and new ones are added automatically by CSV import.
