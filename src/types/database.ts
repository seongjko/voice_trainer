export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      board_shares: {
        Row: {
          board: string
          recording: string
          shared_at: string
        }
        ComputedFields: never
        Insert: {
          board: string
          recording: string
          shared_at?: string
        }
        Update: {
          board?: string
          recording?: string
          shared_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "board_shares_board_fkey"
            columns: ["board"]
            isOneToOne: false
            referencedRelation: "pairs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "board_shares_recording_fkey"
            columns: ["recording"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_uploads: {
        Row: {
          attempts: number
          day: string
          owner: string
        }
        ComputedFields: never
        Insert: {
          attempts: number
          day: string
          owner: string
        }
        Update: {
          attempts?: number
          day?: string
          owner?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_uploads_owner_fkey"
            columns: ["owner"]
            isOneToOne: true
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
        ]
      }
      invites: {
        Row: {
          code: string | null
          owner: string
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          owner: string
        }
        Update: {
          code?: string | null
          owner?: string
        }
        Relationships: [
          {
            foreignKeyName: "invites_owner_fkey"
            columns: ["owner"]
            isOneToOne: true
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
        ]
      }
      members: {
        Row: {
          id: string
          nickname: string
          teacher: boolean
        }
        ComputedFields: never
        Insert: {
          id: string
          nickname: string
          teacher: boolean
        }
        Update: {
          id?: string
          nickname?: string
          teacher?: boolean
        }
        Relationships: []
      }
      pairs: {
        Row: {
          accepted_at: string
          id: string
          pupil: string
          tutor: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string
          id?: string
          pupil: string
          tutor: string
        }
        Update: {
          accepted_at?: string
          id?: string
          pupil?: string
          tutor?: string
        }
        Relationships: [
          {
            foreignKeyName: "pairs_pupil_fkey"
            columns: ["pupil"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pairs_tutor_fkey"
            columns: ["tutor"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
        ]
      }
      post_reads: {
        Row: {
          post_id: string
          read_at: string | null
          reader: string
        }
        ComputedFields: never
        Insert: {
          post_id: string
          read_at?: string | null
          reader: string
        }
        Update: {
          post_id?: string
          read_at?: string | null
          reader?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_reads_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_reads_reader_fkey"
            columns: ["reader"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
        ]
      }
      posts: {
        Row: {
          author: string
          automatic_title: boolean
          body: string | null
          created: string | null
          end_ms: number | null
          expires: string | null
          id: string
          kind: Database["public"]["Enums"]["post_kind"]
          parent: string | null
          path: string | null
          peaks: number[] | null
          rating: string | null
          ready: boolean | null
          removed: boolean | null
          responds_to: string | null
          room: string
          seconds: number | null
          seen: boolean | null
          start_ms: number | null
          tags: string[] | null
          title: string | null
        }
        ComputedFields: never
        Insert: {
          author: string
          automatic_title?: boolean
          body?: string | null
          created?: string | null
          end_ms?: number | null
          expires?: string | null
          id?: string
          kind: Database["public"]["Enums"]["post_kind"]
          parent?: string | null
          path?: string | null
          peaks?: number[] | null
          rating?: string | null
          ready?: boolean | null
          removed?: boolean | null
          responds_to?: string | null
          room: string
          seconds?: number | null
          seen?: boolean | null
          start_ms?: number | null
          tags?: string[] | null
          title?: string | null
        }
        Update: {
          author?: string
          automatic_title?: boolean
          body?: string | null
          created?: string | null
          end_ms?: number | null
          expires?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["post_kind"]
          parent?: string | null
          path?: string | null
          peaks?: number[] | null
          rating?: string | null
          ready?: boolean | null
          removed?: boolean | null
          responds_to?: string | null
          room?: string
          seconds?: number | null
          seen?: boolean | null
          start_ms?: number | null
          tags?: string[] | null
          title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "posts_author_fkey"
            columns: ["author"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_parent_fkey"
            columns: ["parent"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_responds_to_fkey"
            columns: ["responds_to"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      practice_recovery: {
        Row: {
          fingerprint: string
          owner: string
          reserved_until: string | null
        }
        ComputedFields: never
        Insert: {
          fingerprint: string
          owner: string
          reserved_until?: string | null
        }
        Update: {
          fingerprint?: string
          owner?: string
          reserved_until?: string | null
        }
        Relationships: []
      }
      push_schedules: {
        Row: {
          ends: number
          first_day: string | null
          last_day: string | null
          owner: string
          starts: number
          weekdays: number[]
        }
        ComputedFields: never
        Insert: {
          ends?: number
          first_day?: string | null
          last_day?: string | null
          owner?: string
          starts?: number
          weekdays?: number[]
        }
        Update: {
          ends?: number
          first_day?: string | null
          last_day?: string | null
          owner?: string
          starts?: number
          weekdays?: number[]
        }
        Relationships: [
          {
            foreignKeyName: "push_schedules_owner_fkey"
            columns: ["owner"]
            isOneToOne: true
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
        ]
      }
      recording_pitch: {
        Row: {
          cents: number[]
          recording: string
        }
        ComputedFields: never
        Insert: {
          cents: number[]
          recording: string
        }
        Update: {
          cents?: number[]
          recording?: string
        }
        Relationships: [
          {
            foreignKeyName: "recording_pitch_recording_fkey"
            columns: ["recording"]
            isOneToOne: true
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      recording_stars: {
        Row: {
          owner: string
          recording: string
        }
        ComputedFields: never
        Insert: {
          owner: string
          recording: string
        }
        Update: {
          owner?: string
          recording?: string
        }
        Relationships: [
          {
            foreignKeyName: "recording_stars_owner_fkey"
            columns: ["owner"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recording_stars_recording_fkey"
            columns: ["recording"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      recording_timbre: {
        Row: {
          flags: number[]
          recording: string
        }
        ComputedFields: never
        Insert: {
          flags: number[]
          recording: string
        }
        Update: {
          flags?: number[]
          recording?: string
        }
        Relationships: [
          {
            foreignKeyName: "recording_timbre_recording_fkey"
            columns: ["recording"]
            isOneToOne: true
            referencedRelation: "recording_pitch"
            referencedColumns: ["recording"]
          },
        ]
      }
      requests: {
        Row: {
          pupil: string
          tutor: string
        }
        ComputedFields: never
        Insert: {
          pupil: string
          tutor: string
        }
        Update: {
          pupil?: string
          tutor?: string
        }
        Relationships: [
          {
            foreignKeyName: "requests_pupil_fkey"
            columns: ["pupil"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requests_tutor_fkey"
            columns: ["tutor"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
        ]
      }
      studio_operator: {
        Row: {
          account: string
          instructor: string | null
          singleton: boolean
        }
        ComputedFields: never
        Insert: {
          account: string
          instructor?: string | null
          singleton?: boolean
        }
        Update: {
          account?: string
          instructor?: string | null
          singleton?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "studio_operator_instructor_fkey"
            columns: ["instructor"]
            isOneToOne: true
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_sessions: {
        Row: {
          account: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          account: string
          session_id: string
        }
        Update: {
          account?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "teacher_sessions_account_fkey"
            columns: ["account"]
            isOneToOne: false
            referencedRelation: "studio_operator"
            referencedColumns: ["account"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_student: { Args: { student: string }; Returns: undefined }
      board_access: {
        Args: { channel: string; item: string; parent_id: string }
        Returns: boolean
      }
      board_page: {
        Args: {
          directory: boolean
          page_number: number
          page_size: number
          selected: string
          starred_only?: boolean
          waiting: boolean
        }
        Returns: Json
      }
      can_upload: { Args: { filename: string }; Returns: boolean }
      claim_push: {
        Args: Record<PropertyKey, never>
        Returns: {
          board: string
          cutoff: string
          endpoint: string
          job: string
          keys: Json
          kind: string
          recording: string
        }[]
      }
      compose: {
        Args: {
          channel: string
          duration: number
          ext: string
          heading: string
          memo: string
          reply: string
        }
        Returns: {
          author: string
          automatic_title: boolean
          body: string | null
          created: string | null
          end_ms: number | null
          expires: string | null
          id: string
          kind: Database["public"]["Enums"]["post_kind"]
          parent: string | null
          path: string | null
          peaks: number[] | null
          rating: string | null
          ready: boolean | null
          removed: boolean | null
          responds_to: string | null
          room: string
          seconds: number | null
          seen: boolean | null
          start_ms: number | null
          tags: string[] | null
          title: string | null
        }
        SetofOptions: {
          from: "*"
          to: "posts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      connect_peer: { Args: { token: string }; Returns: undefined }
      create_recording: {
        Args: {
          automatic: boolean
          channel: string
          duration: number
          ext: string
          heading: string
          memo: string
        }
        Returns: {
          author: string
          automatic_title: boolean
          body: string | null
          created: string | null
          end_ms: number | null
          expires: string | null
          id: string
          kind: Database["public"]["Enums"]["post_kind"]
          parent: string | null
          path: string | null
          peaks: number[] | null
          rating: string | null
          ready: boolean | null
          removed: boolean | null
          responds_to: string | null
          room: string
          seconds: number | null
          seen: boolean | null
          start_ms: number | null
          tags: string[] | null
          title: string | null
        }
        SetofOptions: {
          from: "*"
          to: "posts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      finish_push: {
        Args: { deferred?: string[]; expired: string[]; sent: string[] }
        Returns: undefined
      }
      issue: { Args: Record<PropertyKey, never>; Returns: string }
      listed_teacher: { Args: { candidate: string }; Returns: boolean }
      mark_pitch: {
        Args: {
          channel: string
          end_at: number
          labels?: string[]
          memo: string
          recording: string
          start_at: number
          target?: string
          verdict?: string
        }
        Returns: string
      }
      mark_read: { Args: { items: string[] }; Returns: undefined }
      new_recovery_code: { Args: Record<PropertyKey, never>; Returns: string }
      operator_profile: { Args: { as_teacher?: boolean }; Returns: Json }
      post_action: {
        Args: { action: string; item: string }
        Returns: undefined
      }
      practice_actor: { Args: Record<PropertyKey, never>; Returns: string }
      practice_month: {
        Args: { selected: string }
        Returns: {
          day_number: number
          recordings: number
        }[]
      }
      publish_audio: {
        Args: { item: string; waveform: number[] }
        Returns: undefined
      }
      push_device: {
        Args: { address: string; credentials?: Json; operation: string }
        Returns: boolean
      }
      push_position: {
        Args: { channel: string; recording_id: string }
        Returns: number
      }
      reserve_recovery: {
        Args: { login_email: string; token: string }
        Returns: string
      }
      share_recording: {
        Args: { item: string; target: string }
        Returns: undefined
      }
      studio_page: {
        Args: {
          directory: boolean
          page_number: number
          page_size: number
          selected: string
        }
        Returns: Json
      }
      use_recovery_code: {
        Args: { login_email: string; token: string }
        Returns: string
      }
      visible_practice: {
        Args: { channel: string; parent_id: string; recorded: string }
        Returns: boolean
      }
    }
    Enums: {
      post_kind: "recording" | "private_note" | "question" | "feedback"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      post_kind: ["recording", "private_note", "question", "feedback"],
    },
  },
} as const
