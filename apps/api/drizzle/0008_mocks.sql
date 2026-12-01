CREATE TABLE "mock_orders" (
	"service_id" text NOT NULL,
	"errand_ref" text NOT NULL,
	"step" text,
	"next_step_at" timestamp with time zone,
	"payload_json" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mock_orders_service_id_errand_ref_pk" PRIMARY KEY("service_id","errand_ref")
);
--> statement-breakpoint
CREATE TABLE "mock_switches" (
	"service_id" text PRIMARY KEY NOT NULL,
	"switches_json" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
