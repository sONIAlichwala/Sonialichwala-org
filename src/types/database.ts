export type UserRole = 'admin' | 'editor' | 'viewer';
export type WarehouseCode = 'general' | 'sales';
export type BoxStatus = 'open' | 'full' | 'archived';
export type ItemCondition = 'new' | 'like_new' | 'used' | 'damaged' | 'for_parts';
export type SaleStatus = 'available' | 'reserved' | 'sold';
export type EmbeddingState = 'pending' | 'ready' | 'failed';

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  role: UserRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Invitation {
  id: string;
  email: string;
  role: UserRole;
  token: string;
  invited_by: string | null;
  accepted_at: string | null;
  expires_at: string;
  created_at: string;
}

export interface Warehouse {
  id: string;
  code: WarehouseCode;
  name: string;
  description: string | null;
  created_at: string;
}

export interface Location {
  id: string;
  warehouse_id: string;
  room: string | null;
  rack: string | null;
  shelf: string | null;
  position: string | null;
  custom_label: string | null;
  description: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  icon: string;
  color: string;
  keywords: string[];
  created_at: string;
}

export interface Box {
  id: string;
  warehouse_id: string;
  box_number: number;
  qr_token: string;
  name: string;
  description: string | null;
  status: BoxStatus;
  location_id: string | null;
  max_items: number | null;
  width_cm: number | null;
  height_cm: number | null;
  depth_cm: number | null;
  photo_path: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface SalesData {
  item_id: string;
  purchase_price: number | null;
  sale_price: number | null;
  currency: string;
  condition: ItemCondition;
  sale_status: SaleStatus;
  sales_notes: string | null;
  sold_at: string | null;
  updated_at: string;
}

export interface ItemPhoto {
  id: string;
  item_id: string;
  storage_path: string;
  is_primary: boolean;
  sort_order: number;
  embedding_model: string | null;
  embedding_status: EmbeddingState;
  embedding_error: string | null;
  visual_fingerprint: number[] | null;
  created_by: string | null;
  created_at: string;
}

export interface Item {
  id: string;
  warehouse_id: string;
  box_id: string | null;
  location_id: string | null;
  category_id: string | null;
  name: string;
  description: string | null;
  quantity: number;
  specs: Record<string, string>;
  width_cm: number | null;
  height_cm: number | null;
  depth_cm: number | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ItemWithRelations extends Item {
  warehouse?: Warehouse;
  box?: Box | null;
  location?: Location | null;
  category?: Category | null;
  sales_data?: SalesData | null;
  photos?: ItemPhoto[];
}

export interface SearchResultRow {
  item_id: string;
  name: string;
  description: string | null;
  quantity: number;
  specs: Record<string, string>;
  notes: string | null;
  warehouse_code: WarehouseCode;
  warehouse_name: string;
  box_id: string | null;
  box_number: number | null;
  box_name: string | null;
  box_status: BoxStatus | null;
  category_id: string | null;
  category_name: string | null;
  category_color: string | null;
  location_label: string | null;
  location_source: 'item' | 'box' | null;
  primary_photo_path: string | null;
  purchase_price: number | null;
  sale_price: number | null;
  condition: ItemCondition | null;
  sale_status: SaleStatus | null;
  relevance: number;
  updated_at: string;
}

export interface BoxSuggestion {
  box_id: string;
  box_number: number;
  box_name: string;
  box_status: BoxStatus;
  warehouse_code: WarehouseCode;
  score: number;
  matched_items: string[];
  reason: string;
}

export interface VisualMatchResult {
  item_id: string;
  name: string;
  quantity: number;
  warehouse_code: WarehouseCode;
  warehouse_name: string;
  box_number: number | null;
  box_name: string | null;
  location_label: string | null;
  matched_photo_path: string | null;
  similarity: number;
}

export interface SalesSummary {
  available_items: number;
  reserved_items: number;
  sold_items: number;
  available_units: number;
  reserved_units: number;
  sold_units: number;
  total_active_sale_value: number;
  total_sold_value: number;
}

export interface DashboardStats {
  general_boxes_count: number;
  sales_boxes_count: number;
  general_items_count: number;
  sales_items_count: number;
  general_units_count: number;
  sales_units_count: number;
  uncategorized_count: number;
  photos_ready_ai: number;
  photos_total: number;
}

export type PendingMutationType =
  | 'create_item'
  | 'update_item'
  | 'move_item_box'
  | 'transfer_warehouse'
  | 'change_box_status';

export interface PendingMutation {
  id: string;
  type: PendingMutationType;
  label: string;
  payload: Record<string, unknown>;
  expected_updated_at?: string;
  created_at: string;
  attempts: number;
  last_error?: string;
}

export interface SyncConflict {
  mutation: PendingMutation;
  serverRecord: Record<string, unknown>;
  reason: string;
}
