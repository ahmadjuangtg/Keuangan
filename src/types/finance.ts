export type WorkspaceType = "personal" | "business";

export type WalletType = "cash" | "bank" | "ewallet" | "credit_card";

export type TransactionType = "income" | "expense" | "transfer";

export type CategoryType = "income" | "expense";

export type CategoryGroupType =
  | "revenue"
  | "operational"
  | "non_operational"
  | "personal";

export type TransactionSource = "web" | "telegram_photo" | "telegram_chat";

export interface Workspace {
  id: string;
  owner_id: string;
  name: string;
  type: WorkspaceType;
  description?: string | null;
  color: string;
  created_at: string;
}

export interface Wallet {
  id: string;
  workspace_id: string;
  name: string;
  type: WalletType;
  initial_balance: number;
  current_balance?: number;
  color: string;
  is_default: boolean;
  created_at: string;
}

export interface Category {
  id: string;
  workspace_id: string;
  name: string;
  type: CategoryType;
  group_type: CategoryGroupType;
  color: string;
  created_at: string;
}

export interface Transaction {
  id: string;
  workspace_id: string;
  wallet_id: string;
  to_wallet_id?: string | null;
  category_id?: string | null;
  type: TransactionType;
  amount: number;
  description: string;
  items_detail?: string | null;
  transaction_date: string; // YYYY-MM-DD
  source: TransactionSource;
  telegram_file_id?: string | null;
  image_hash?: string | null;
  created_at: string;
  // Joined helper fields for UI display
  wallet_name?: string;
  to_wallet_name?: string;
  category_name?: string;
  category_color?: string;
}

export interface TelegramDraft {
  id: string; // short 8-char id for Telegram 64-byte callback_data limit
  owner_id: string;
  telegram_chat_id: number;
  telegram_message_id?: number | null;
  workspace_id: string;
  wallet_id: string;
  to_wallet_id?: string | null;
  category_id?: string | null;
  type: TransactionType;
  amount: number;
  description: string;
  items_detail?: string | null;
  transaction_date: string;
  source: "telegram_photo" | "telegram_chat";
  telegram_file_id?: string | null;
  image_hash?: string | null;
  duplicate_warning?: string | null;
  created_at: string;
}

export interface TelegramLinkInfo {
  hasBotToken: boolean;
  hasGeminiKey: boolean;
  botUsername?: string | null;
  botFirstName?: string | null;
  linkedTelegramUserId?: number | null;
  linkedTelegramUsername?: string | null;
  pairingCode: string;
  pollerRunning: boolean;
  lastUpdateAt?: string | null;
}

export interface WorkspaceSnapshot {
  mode: "supabase" | "local";
  userEmail: string;
  workspaces: Workspace[];
  activeWorkspace: Workspace;
  wallets: Wallet[];
  categories: Category[];
  transactions: Transaction[];
  summary: {
    totalBalance: number;
    monthlyIncome: number;
    monthlyExpense: number;
    monthlyNet: number;
    selectedMonth: string; // YYYY-MM
  };
}
