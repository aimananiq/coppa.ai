
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "academic_rulesets": {
                  Row: {
                    "created_at": string,"id": string,"institution_id": string | null,"key": string,"rules": NonNullable<Json>,"source_reference": string,"status": Database["public"]['Enums']["ruleset_status"],"verified_at": string | null,"verified_by": string | null,"version": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"institution_id"?: string | null,"key": string,"rules": NonNullable<Json>,"source_reference": string,"status"?: Database["public"]['Enums']["ruleset_status"],"verified_at"?: string | null,"verified_by"?: string | null,"version": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"institution_id"?: string | null,"key"?: string,"rules"?: NonNullable<Json>,"source_reference"?: string,"status"?: Database["public"]['Enums']["ruleset_status"],"verified_at"?: string | null,"verified_by"?: string | null,"version"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "academic_rulesets_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_logs": {
                  Row: {
                    "action": string,"actor_id": string | null,"created_at": string,"details": NonNullable<Json>,"entity_id": string | null,"entity_type": string,"id": number,"institution_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"created_at"?: string,"details"?: NonNullable<Json>,"entity_id"?: string | null,"entity_type": string,"id"?: never,"institution_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"created_at"?: string,"details"?: NonNullable<Json>,"entity_id"?: string | null,"entity_type"?: string,"id"?: never,"institution_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_logs_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    }
                  ]
                },"clo_plo_mappings": {
                  Row: {
                    "clo_id": string,"institution_id": string,"plo_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "clo_id": string,"institution_id": string,"plo_id": string
                  }
                  Update: {
                    "clo_id"?: string,"institution_id"?: string,"plo_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "clo_plo_mappings_clo_id_fkey"
      columns: ["clo_id"]
isOneToOne: false
      referencedRelation: "course_outcomes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "clo_plo_mappings_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "clo_plo_mappings_plo_id_fkey"
      columns: ["plo_id"]
isOneToOne: false
      referencedRelation: "programme_outcomes"
      referencedColumns: ["id"]
    }
                  ]
                },"conversations": {
                  Row: {
                    "agent_id": string,"created_at": string,"id": string,"institution_id": string,"title": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agent_id": string,"created_at"?: string,"id"?: string,"institution_id": string,"title"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "agent_id"?: string,"created_at"?: string,"id"?: string,"institution_id"?: string,"title"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "conversations_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    }
                  ]
                },"course_outcomes": {
                  Row: {
                    "code": string,"course_id": string,"created_at": string,"id": string,"institution_id": string,"statement": string,"taxonomy_level": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"course_id": string,"created_at"?: string,"id"?: string,"institution_id": string,"statement": string,"taxonomy_level"?: string | null
                  }
                  Update: {
                    "code"?: string,"course_id"?: string,"created_at"?: string,"id"?: string,"institution_id"?: string,"statement"?: string,"taxonomy_level"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "course_outcomes_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "course_outcomes_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    }
                  ]
                },"courses": {
                  Row: {
                    "code": string,"created_at": string,"credits": number | null,"id": string,"institution_id": string,"name": string,"programme_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"credits"?: number | null,"id"?: string,"institution_id": string,"name": string,"programme_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"credits"?: number | null,"id"?: string,"institution_id"?: string,"name"?: string,"programme_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "courses_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "courses_programme_id_fkey"
      columns: ["programme_id"]
isOneToOne: false
      referencedRelation: "programmes"
      referencedColumns: ["id"]
    }
                  ]
                },"document_versions": {
                  Row: {
                    "content": NonNullable<Json>,"created_at": string,"created_by": string,"document_id": string,"id": string,"institution_id": string,"ruleset_id": string | null,"template_id": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "content": NonNullable<Json>,"created_at"?: string,"created_by": string,"document_id": string,"id"?: string,"institution_id": string,"ruleset_id"?: string | null,"template_id"?: string | null,"version": number
                  }
                  Update: {
                    "content"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string,"document_id"?: string,"id"?: string,"institution_id"?: string,"ruleset_id"?: string | null,"template_id"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_versions_document_id_fkey"
      columns: ["document_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_versions_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_versions_ruleset_id_fkey"
      columns: ["ruleset_id"]
isOneToOne: false
      referencedRelation: "academic_rulesets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_versions_template_id_fkey"
      columns: ["template_id"]
isOneToOne: false
      referencedRelation: "templates"
      referencedColumns: ["id"]
    }
                  ]
                },"documents": {
                  Row: {
                    "course_id": string | null,"created_at": string,"created_by": string,"current_version": number,"doc_type": string,"id": string,"institution_id": string,"status": Database["public"]['Enums']["record_status"],"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "course_id"?: string | null,"created_at"?: string,"created_by": string,"current_version"?: number,"doc_type": string,"id"?: string,"institution_id": string,"status"?: Database["public"]['Enums']["record_status"],"title": string,"updated_at"?: string
                  }
                  Update: {
                    "course_id"?: string | null,"created_at"?: string,"created_by"?: string,"current_version"?: number,"doc_type"?: string,"id"?: string,"institution_id"?: string,"status"?: Database["public"]['Enums']["record_status"],"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "documents_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "documents_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    }
                  ]
                },"institutions": {
                  Row: {
                    "created_at": string,"created_by": string,"id": string,"name": string,"slug": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by": string,"id"?: string,"name": string,"slug": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"id"?: string,"name"?: string,"slug"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"jobs": {
                  Row: {
                    "created_at": string,"created_by": string | null,"error": string | null,"id": string,"institution_id": string,"payload": NonNullable<Json>,"result": Json | null,"status": Database["public"]['Enums']["job_status"],"type": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"error"?: string | null,"id"?: string,"institution_id": string,"payload"?: NonNullable<Json>,"result"?: Json | null,"status"?: Database["public"]['Enums']["job_status"],"type": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"error"?: string | null,"id"?: string,"institution_id"?: string,"payload"?: NonNullable<Json>,"result"?: Json | null,"status"?: Database["public"]['Enums']["job_status"],"type"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "jobs_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    }
                  ]
                },"knowledge_chunks": {
                  Row: {
                    "chunk_index": number,"content": string,"created_at": string,"embedding": string | null,"id": string,"institution_id": string,"metadata": NonNullable<Json>,"source_path": string
                  }
                  ComputedFields: never
                  Insert: {
                    "chunk_index": number,"content": string,"created_at"?: string,"embedding"?: string | null,"id"?: string,"institution_id": string,"metadata"?: NonNullable<Json>,"source_path": string
                  }
                  Update: {
                    "chunk_index"?: number,"content"?: string,"created_at"?: string,"embedding"?: string | null,"id"?: string,"institution_id"?: string,"metadata"?: NonNullable<Json>,"source_path"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "knowledge_chunks_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    }
                  ]
                },"memberships": {
                  Row: {
                    "created_at": string,"id": string,"institution_id": string,"role": Database["public"]['Enums']["app_role"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"institution_id": string,"role"?: Database["public"]['Enums']["app_role"],"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"institution_id"?: string,"role"?: Database["public"]['Enums']["app_role"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "memberships_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    }
                  ]
                },"messages": {
                  Row: {
                    "agent_id": string | null,"content": string,"conversation_id": string,"created_at": string,"id": string,"institution_id": string,"metadata": NonNullable<Json>,"role": Database["public"]['Enums']["message_role"]
                  }
                  ComputedFields: never
                  Insert: {
                    "agent_id"?: string | null,"content": string,"conversation_id": string,"created_at"?: string,"id"?: string,"institution_id": string,"metadata"?: NonNullable<Json>,"role": Database["public"]['Enums']["message_role"]
                  }
                  Update: {
                    "agent_id"?: string | null,"content"?: string,"conversation_id"?: string,"created_at"?: string,"id"?: string,"institution_id"?: string,"metadata"?: NonNullable<Json>,"role"?: Database["public"]['Enums']["message_role"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "messages_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"email": string | null,"full_name": string | null,"id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email"?: string | null,"full_name"?: string | null,"id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"email"?: string | null,"full_name"?: string | null,"id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"programme_outcomes": {
                  Row: {
                    "code": string,"created_at": string,"domain": string | null,"id": string,"institution_id": string,"programme_id": string,"statement": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"domain"?: string | null,"id"?: string,"institution_id": string,"programme_id": string,"statement": string
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"domain"?: string | null,"id"?: string,"institution_id"?: string,"programme_id"?: string,"statement"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "programme_outcomes_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "programme_outcomes_programme_id_fkey"
      columns: ["programme_id"]
isOneToOne: false
      referencedRelation: "programmes"
      referencedColumns: ["id"]
    }
                  ]
                },"programmes": {
                  Row: {
                    "code": string,"created_at": string,"id": string,"institution_id": string,"level": string | null,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"id"?: string,"institution_id": string,"level"?: string | null,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"id"?: string,"institution_id"?: string,"level"?: string | null,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "programmes_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    }
                  ]
                },"templates": {
                  Row: {
                    "created_at": string,"definition": NonNullable<Json>,"doc_type": string,"id": string,"institution_id": string | null,"ruleset_id": string | null,"status": Database["public"]['Enums']["ruleset_status"],"version": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"definition": NonNullable<Json>,"doc_type": string,"id"?: string,"institution_id"?: string | null,"ruleset_id"?: string | null,"status"?: Database["public"]['Enums']["ruleset_status"],"version": string
                  }
                  Update: {
                    "created_at"?: string,"definition"?: NonNullable<Json>,"doc_type"?: string,"id"?: string,"institution_id"?: string | null,"ruleset_id"?: string | null,"status"?: Database["public"]['Enums']["ruleset_status"],"version"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "templates_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "templates_ruleset_id_fkey"
      columns: ["ruleset_id"]
isOneToOne: false
      referencedRelation: "academic_rulesets"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "create_institution":
{ Args: { "p_name": string,"p_slug": string }; Returns: string
                           },
"has_role":
{ Args: { "allowed": (Database["public"]['Enums']["app_role"])[],"target_institution": string }; Returns: boolean
                           },
"is_member":
{ Args: { "target_institution": string }; Returns: boolean
                           }
          }
          Enums: {
            "app_role": "owner"|"admin"|"qa_officer"|"programme_leader"|"lecturer"|"viewer","job_status": "queued"|"running"|"succeeded"|"failed","message_role": "user"|"assistant"|"system","record_status": "draft"|"in_review"|"approved"|"archived","ruleset_status": "draft_unverified"|"verified"|"retired"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "app_role": ["owner", "admin", "qa_officer", "programme_leader", "lecturer", "viewer"],"job_status": ["queued", "running", "succeeded", "failed"],"message_role": ["user", "assistant", "system"],"record_status": ["draft", "in_review", "approved", "archived"],"ruleset_status": ["draft_unverified", "verified", "retired"]
          }
        }
} as const
