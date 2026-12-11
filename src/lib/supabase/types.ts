import type { SupabaseClient } from "@supabase/supabase-js";
import type { CreditType, OutflowTag, PaymentChannel } from "@/lib/accounting";

export type StoreType =
  | "provisions_retail"
  | "pos_agent"
  | "food_drinks"
  | "beauty_pharmacy"
  | "other";

export type Database = {
  public: {
    Tables: {
      business_profiles: {
        Row: {
          id: string;
          business_name: string;
          business_type: StoreType;
          opening_time: string;
          closing_time: string;
          currency_code: "NGN";
          onboarding_completed: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          business_name: string;
          business_type?: StoreType;
          opening_time?: string;
          closing_time?: string;
          currency_code?: "NGN";
          onboarding_completed?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_name?: string;
          business_type?: StoreType;
          opening_time?: string;
          closing_time?: string;
          currency_code?: "NGN";
          onboarding_completed?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      daily_closeouts: {
        Row: {
          id: string;
          user_id: string;
          closeout_date: string;
          closing_cash_minor: number;
          closing_pos_minor: number;
          opening_cash_minor: number | null;
          opening_pos_minor: number | null;
          is_baseline: boolean;
          notes: string | null;
          client_mutation_id: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          closeout_date: string;
          closing_cash_minor: number;
          closing_pos_minor: number;
          opening_cash_minor?: number | null;
          opening_pos_minor?: number | null;
          is_baseline?: boolean;
          notes?: string | null;
          client_mutation_id: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          closeout_date?: string;
          closing_cash_minor?: number;
          closing_pos_minor?: number;
          opening_cash_minor?: number | null;
          opening_pos_minor?: number | null;
          is_baseline?: boolean;
          notes?: string | null;
          client_mutation_id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      outflows: {
        Row: {
          id: string;
          user_id: string;
          closeout_id: string;
          outflow_date: string;
          amount_minor: number;
          tag: OutflowTag;
          note: string | null;
          client_mutation_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          closeout_id: string;
          outflow_date: string;
          amount_minor: number;
          tag: OutflowTag;
          note?: string | null;
          client_mutation_id: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          closeout_id?: string;
          outflow_date?: string;
          amount_minor?: number;
          tag?: OutflowTag;
          note?: string | null;
          client_mutation_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      credit_entries: {
        Row: {
          id: string;
          user_id: string;
          closeout_id: string;
          entry_date: string;
          customer_name: string;
          customer_key: string;
          credit_type: CreditType;
          amount_minor: number;
          note: string | null;
          client_mutation_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          closeout_id: string;
          entry_date: string;
          customer_name: string;
          credit_type: CreditType;
          amount_minor: number;
          note?: string | null;
          client_mutation_id: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          closeout_id?: string;
          entry_date?: string;
          customer_name?: string;
          credit_type?: CreditType;
          amount_minor?: number;
          note?: string | null;
          client_mutation_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      credit_repayments: {
        Row: {
          id: string;
          user_id: string;
          closeout_id: string;
          repayment_date: string;
          customer_name: string;
          customer_key: string;
          amount_minor: number;
          payment_channel: PaymentChannel;
          note: string | null;
          client_mutation_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          closeout_id: string;
          repayment_date: string;
          customer_name: string;
          amount_minor: number;
          payment_channel?: PaymentChannel;
          note?: string | null;
          client_mutation_id: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          closeout_id?: string;
          repayment_date?: string;
          customer_name?: string;
          amount_minor?: number;
          payment_channel?: PaymentChannel;
          note?: string | null;
          client_mutation_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type KudilogSupabaseClient = SupabaseClient<Database>;

export type BusinessProfileRow =
  Database["public"]["Tables"]["business_profiles"]["Row"];
export type DailyCloseoutRow =
  Database["public"]["Tables"]["daily_closeouts"]["Row"];
export type OutflowRow = Database["public"]["Tables"]["outflows"]["Row"];
export type CreditEntryRow =
  Database["public"]["Tables"]["credit_entries"]["Row"];
export type CreditRepaymentRow =
  Database["public"]["Tables"]["credit_repayments"]["Row"];
