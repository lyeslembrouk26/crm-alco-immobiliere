CREATE TYPE "public"."activity_type" AS ENUM('appel', 'whatsapp', 'rdv', 'doleance', 'reclamation', 'note', 'email', 'position');--> statement-breakpoint
CREATE TYPE "public"."doc_category" AS ENUM('identite', 'financier', 'contrat', 'autre');--> statement-breakpoint
CREATE TYPE "public"."lot_status" AS ENUM('libre', 'option', 'reserve', 'vendu');--> statement-breakpoint
CREATE TYPE "public"."rdv_status" AS ENUM('planifie', 'honore', 'annule');--> statement-breakpoint
CREATE TYPE "public"."reservation_status" AS ENUM('active', 'expiree', 'annulee');--> statement-breakpoint
CREATE TYPE "public"."reservation_type" AS ENUM('option', 'reservation');--> statement-breakpoint
CREATE TYPE "public"."role" AS ENUM('admin', 'directeur', 'marketing', 'commercial', 'hotesse');--> statement-breakpoint
CREATE TYPE "public"."stage" AS ENUM('lead', 'mql', 'sql', 'opportunite', 'reservataire', 'client', 'perdu');--> statement-breakpoint
CREATE TYPE "public"."temperature" AS ENUM('froid', 'moyen', 'chaud');--> statement-breakpoint
CREATE TABLE "activities" (
	"id" serial PRIMARY KEY NOT NULL,
	"contact_id" integer NOT NULL,
	"type" "activity_type" NOT NULL,
	"content" text DEFAULT '' NOT NULL,
	"user_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "appointments" (
	"id" serial PRIMARY KEY NOT NULL,
	"contact_id" integer NOT NULL,
	"scheduled_at" timestamp with time zone NOT NULL,
	"sales_center_id" integer,
	"notes" text DEFAULT '' NOT NULL,
	"status" "rdv_status" DEFAULT 'planifie' NOT NULL,
	"user_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contacts" (
	"id" serial PRIMARY KEY NOT NULL,
	"ref" text NOT NULL,
	"client_ref" text,
	"is_client" boolean DEFAULT false NOT NULL,
	"converted_at" timestamp with time zone,
	"last_name" text NOT NULL,
	"first_name" text DEFAULT '' NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"phone_norm" text DEFAULT '' NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	"activity" text DEFAULT '' NOT NULL,
	"persona" text DEFAULT '' NOT NULL,
	"family_situation" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'Actif' NOT NULL,
	"stage" "stage" DEFAULT 'lead' NOT NULL,
	"commercial_id" integer,
	"source" text DEFAULT '' NOT NULL,
	"temperature" "temperature" DEFAULT 'froid' NOT NULL,
	"purchase_horizon" text DEFAULT '' NOT NULL,
	"financing" text DEFAULT 'inconnu' NOT NULL,
	"budget" bigint,
	"residence_id" integer,
	"score" integer DEFAULT 0 NOT NULL,
	"score_level" text DEFAULT 'COLD' NOT NULL,
	"priority" text DEFAULT 'Basse' NOT NULL,
	"scored_at" timestamp with time zone,
	"custom_bonus" integer DEFAULT 0 NOT NULL,
	"origin" text DEFAULT 'manuel' NOT NULL,
	"web_label" text DEFAULT '' NOT NULL,
	"welcome_mail_sent_at" timestamp with time zone,
	"hist_ref" text DEFAULT '' NOT NULL,
	"hist_client_type" text DEFAULT '' NOT NULL,
	"hist_situation" text DEFAULT '' NOT NULL,
	"hist_income" text DEFAULT '' NOT NULL,
	"hist_commune" text DEFAULT '' NOT NULL,
	"hist_commercial" text DEFAULT '' NOT NULL,
	"last_interaction_at" timestamp with time zone,
	"created_by_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contacts_ref_unique" UNIQUE("ref"),
	CONSTRAINT "contacts_client_ref_unique" UNIQUE("client_ref")
);
--> statement-breakpoint
CREATE TABLE "counters" (
	"key" text PRIMARY KEY NOT NULL,
	"value" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" serial PRIMARY KEY NOT NULL,
	"contact_id" integer NOT NULL,
	"category" "doc_category" DEFAULT 'autre' NOT NULL,
	"filename" text NOT NULL,
	"stored_name" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"uploaded_by_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" serial PRIMARY KEY NOT NULL,
	"contact_id" integer NOT NULL,
	"kind" text NOT NULL,
	"label" text NOT NULL,
	"details" jsonb,
	"important" boolean DEFAULT false NOT NULL,
	"user_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lots" (
	"id" serial PRIMARY KEY NOT NULL,
	"residence_id" integer NOT NULL,
	"numero" text NOT NULL,
	"property_type" text DEFAULT 'Appartement' NOT NULL,
	"typology" text DEFAULT '' NOT NULL,
	"surface" numeric(8, 2),
	"floor" integer,
	"bedrooms" integer,
	"has_balcony" boolean DEFAULT false NOT NULL,
	"price" bigint DEFAULT 0 NOT NULL,
	"status" "lot_status" DEFAULT 'libre' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"link" text DEFAULT '' NOT NULL,
	"read" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" serial PRIMARY KEY NOT NULL,
	"contact_id" integer NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"property_type" text DEFAULT '' NOT NULL,
	"residence_id" integer,
	"typology" text DEFAULT '' NOT NULL,
	"location" text DEFAULT '' NOT NULL,
	"budget" bigint,
	"surface_min" integer,
	"floor" text DEFAULT '' NOT NULL,
	"bedrooms" integer,
	"balcony" boolean DEFAULT false NOT NULL,
	"other_criteria" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "referentials" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"label" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reservations" (
	"id" serial PRIMARY KEY NOT NULL,
	"ref" text NOT NULL,
	"contact_id" integer NOT NULL,
	"lot_id" integer NOT NULL,
	"type" "reservation_type" NOT NULL,
	"catalog_price" bigint NOT NULL,
	"discount" bigint DEFAULT 0 NOT NULL,
	"net_price" bigint NOT NULL,
	"status" "reservation_status" DEFAULT 'active' NOT NULL,
	"expires_at" timestamp with time zone,
	"created_by_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"cancelled_at" timestamp with time zone,
	CONSTRAINT "reservations_ref_unique" UNIQUE("ref")
);
--> statement-breakpoint
CREATE TABLE "residences" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"commune" text DEFAULT '' NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "residences_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "sales_centers" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	"maps_url" text DEFAULT '' NOT NULL,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "score_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"contact_id" integer NOT NULL,
	"score" integer NOT NULL,
	"level" text NOT NULL,
	"breakdown" jsonb NOT NULL,
	"penalty" integer DEFAULT 0 NOT NULL,
	"rules" jsonb NOT NULL,
	"qualification" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" serial PRIMARY KEY NOT NULL,
	"contact_id" integer NOT NULL,
	"title" text NOT NULL,
	"kind" text DEFAULT 'relance' NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"done" boolean DEFAULT false NOT NULL,
	"assigned_to_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" "role" DEFAULT 'commercial' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "visits" (
	"id" serial PRIMARY KEY NOT NULL,
	"contact_id" integer NOT NULL,
	"sales_center_id" integer,
	"hostess_id" integer,
	"arrival_at" timestamp with time zone NOT NULL,
	"taken_at" timestamp with time zone,
	"departure_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_sales_center_id_sales_centers_id_fk" FOREIGN KEY ("sales_center_id") REFERENCES "public"."sales_centers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_commercial_id_users_id_fk" FOREIGN KEY ("commercial_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_residence_id_residences_id_fk" FOREIGN KEY ("residence_id") REFERENCES "public"."residences"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lots" ADD CONSTRAINT "lots_residence_id_residences_id_fk" FOREIGN KEY ("residence_id") REFERENCES "public"."residences"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_residence_id_residences_id_fk" FOREIGN KEY ("residence_id") REFERENCES "public"."residences"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_lot_id_lots_id_fk" FOREIGN KEY ("lot_id") REFERENCES "public"."lots"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "score_history" ADD CONSTRAINT "score_history_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_assigned_to_id_users_id_fk" FOREIGN KEY ("assigned_to_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_sales_center_id_sales_centers_id_fk" FOREIGN KEY ("sales_center_id") REFERENCES "public"."sales_centers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_hostess_id_users_id_fk" FOREIGN KEY ("hostess_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contacts_phone_norm" ON "contacts" USING btree ("phone_norm");--> statement-breakpoint
CREATE INDEX "contacts_email" ON "contacts" USING btree ("email");--> statement-breakpoint
CREATE INDEX "contacts_stage" ON "contacts" USING btree ("stage");--> statement-breakpoint
CREATE INDEX "contacts_commercial" ON "contacts" USING btree ("commercial_id");--> statement-breakpoint
CREATE INDEX "events_contact" ON "events" USING btree ("contact_id");--> statement-breakpoint
CREATE UNIQUE INDEX "lots_residence_numero" ON "lots" USING btree ("residence_id","numero");--> statement-breakpoint
CREATE INDEX "notifications_user" ON "notifications" USING btree ("user_id","read");--> statement-breakpoint
CREATE UNIQUE INDEX "referentials_kind_label" ON "referentials" USING btree ("kind","label");--> statement-breakpoint
CREATE UNIQUE INDEX "reservations_one_active_per_lot" ON "reservations" USING btree ("lot_id") WHERE status = 'active';