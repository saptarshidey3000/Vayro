export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      rooms: {
        Row: {
          id: string;
          code: string;
          name: string;
          description: string | null;
          convoy_type: "car" | "motorcycle" | "mixed" | "roadtrip";
          max_members: number;
          status: "active" | "closed";
          host_user_id: string;
          sync_version: number;
          last_event_type: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          code: string;
          name: string;
          description?: string | null;
          convoy_type?: "car" | "motorcycle" | "mixed" | "roadtrip";
          max_members?: number;
          status?: "active" | "closed";
          host_user_id: string;
          sync_version?: number;
          last_event_type?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          code?: string;
          name?: string;
          description?: string | null;
          convoy_type?: "car" | "motorcycle" | "mixed" | "roadtrip";
          max_members?: number;
          status?: "active" | "closed";
          host_user_id?: string;
          sync_version?: number;
          last_event_type?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      room_members: {
        Row: {
          id: string;
          room_id: string;
          user_id: string;
          guest_id: string;
          display_name: string;
          callsign: string;
          vehicle_type: "car" | "motorcycle" | "other" | "suv" | "truck" | "lead";
          vehicle_label: string | null;
          avatar_color: string | null;
          role: "host" | "lead" | "tail" | "member";
          is_host: boolean;
          readiness: "ready" | "not_ready";
          joined_at: string;
        };
        Insert: {
          id?: string;
          room_id: string;
          user_id: string;
          guest_id: string;
          display_name: string;
          callsign: string;
          vehicle_type?: "car" | "motorcycle" | "other" | "suv" | "truck" | "lead";
          vehicle_label?: string | null;
          avatar_color?: string | null;
          role?: "host" | "lead" | "tail" | "member";
          is_host?: boolean;
          readiness?: "ready" | "not_ready";
          joined_at?: string;
        };
        Update: {
          id?: string;
          room_id?: string;
          user_id?: string;
          guest_id?: string;
          display_name?: string;
          callsign?: string;
          vehicle_type?: "car" | "motorcycle" | "other" | "suv" | "truck" | "lead";
          vehicle_label?: string | null;
          avatar_color?: string | null;
          role?: "host" | "lead" | "tail" | "member";
          is_host?: boolean;
          readiness?: "ready" | "not_ready";
          joined_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "room_members_room_id_fkey";
            columns: ["room_id"];
            isOneToOne: false;
            referencedRelation: "rooms";
            referencedColumns: ["id"];
          }
        ];
      };
      member_locations: {
        Row: {
          id: string;
          room_id: string;
          member_id: string;
          user_id: string;
          guest_id: string;
          latitude: number | null;
          longitude: number | null;
          accuracy: number | null;
          heading: number | null;
          speed: number | null;
          is_sharing: boolean;
          recorded_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          room_id: string;
          member_id: string;
          user_id: string;
          guest_id: string;
          latitude?: number | null;
          longitude?: number | null;
          accuracy?: number | null;
          heading?: number | null;
          speed?: number | null;
          is_sharing?: boolean;
          recorded_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          room_id?: string;
          member_id?: string;
          user_id?: string;
          guest_id?: string;
          latitude?: number | null;
          longitude?: number | null;
          accuracy?: number | null;
          heading?: number | null;
          speed?: number | null;
          is_sharing?: boolean;
          recorded_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "member_locations_room_id_fkey";
            columns: ["room_id"];
            isOneToOne: false;
            referencedRelation: "rooms";
            referencedColumns: ["id"];
          }
        ];
      };
      radio_floor_leases: {
        Row: {
          room_id: string;
          speaker_user_id: string | null;
          speaker_member_id: string | null;
          participant_identity: string | null;
          speaker_callsign: string | null;
          lease_id: string | null;
          is_transmitting: boolean;
          acquired_at: string | null;
          expires_at: string | null;
          updated_at: string;
        };
        Insert: {
          room_id: string;
          speaker_user_id?: string | null;
          speaker_member_id?: string | null;
          participant_identity?: string | null;
          speaker_callsign?: string | null;
          lease_id?: string | null;
          is_transmitting?: boolean;
          acquired_at?: string | null;
          expires_at?: string | null;
          updated_at?: string;
        };
        Update: {
          room_id?: string;
          speaker_user_id?: string | null;
          speaker_member_id?: string | null;
          participant_identity?: string | null;
          speaker_callsign?: string | null;
          lease_id?: string | null;
          is_transmitting?: boolean;
          acquired_at?: string | null;
          expires_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      create_room_with_host: {
        Args: {
          p_code: string;
          p_name: string;
          p_description?: string | null;
          p_convoy_type: string;
          p_max_members: number;
          p_guest_id: string;
          p_display_name: string;
          p_callsign: string;
          p_vehicle_type: string;
          p_vehicle_label?: string | null;
          p_avatar_color?: string | null;
        };
        Returns: {
          room: Database["public"]["Tables"]["rooms"]["Row"];
          member: Database["public"]["Tables"]["room_members"]["Row"];
        };
      };
      join_room_atomic: {
        Args: {
          p_code: string;
          p_guest_id: string;
          p_display_name: string;
          p_callsign: string;
          p_vehicle_type: string;
          p_vehicle_label?: string | null;
          p_avatar_color?: string | null;
        };
        Returns: {
          room: Database["public"]["Tables"]["rooms"]["Row"];
          member: Database["public"]["Tables"]["room_members"]["Row"];
          already_member: boolean;
        };
      };
      leave_room_atomic: {
        Args: {
          p_room_id: string;
        };
        Returns: {
          room_closed: boolean;
          new_host_user_id?: string;
          new_host_guest_id?: string;
        };
      };
      update_room_settings: {
        Args: {
          p_room_id: string;
          p_name?: string | null;
          p_description?: string | null;
          p_max_members?: number | null;
          p_status?: string | null;
        };
        Returns: Database["public"]["Tables"]["rooms"]["Row"];
      };
      update_member_readiness_atomic: {
        Args: {
          p_room_id: string;
          p_readiness: string;
        };
        Returns: Database["public"]["Tables"]["room_members"]["Row"];
      };
      update_member_role_atomic: {
        Args: {
          p_room_id: string;
          p_target_user_id: string;
          p_role: string;
        };
        Returns: Database["public"]["Tables"]["room_members"]["Row"];
      };
      remove_member_atomic: {
        Args: {
          p_room_id: string;
          p_target_user_id: string;
        };
        Returns: void;
      };
      get_room_by_code_public: {
        Args: {
          p_code: string;
        };
        Returns: {
          id: string;
          code: string;
          name: string;
          description: string | null;
          convoy_type: "car" | "motorcycle" | "mixed" | "roadtrip";
          status: "active" | "closed";
          max_members: number;
          member_count: number;
          is_removed?: boolean;
          created_at: string;
          updated_at: string;
        } | null;
      };
      upsert_member_location_atomic: {
        Args: {
          p_room_id: string;
          p_latitude: number;
          p_longitude: number;
          p_accuracy: number;
          p_heading?: number | null;
          p_speed?: number | null;
          p_recorded_at?: string;
        };
        Returns: Database["public"]["Tables"]["member_locations"]["Row"];
      };
      clear_member_location_atomic: {
        Args: {
          p_room_id: string;
        };
        Returns: void;
      };
      verify_convoy_radio_access: {
        Args: {
          p_room_id?: string | null;
          p_room_code?: string | null;
        };
        Returns: {
          room_id: string;
          room_code: string;
          room_name: string;
          room_status: "active" | "closed";
          member_id: string;
          user_id: string;
          guest_id: string;
          display_name: string;
          callsign: string;
          role: string;
          vehicle_type: string;
          participant_identity: string;
        };
      };
      acquire_radio_floor_atomic: {
        Args: {
          p_room_id: string;
          p_ttl_seconds?: number;
        };
        Returns: {
          acquired: boolean;
          reason?: string;
          lease_id?: string;
          participant_identity?: string;
          evicted_participant_identity?: string | null;
          lease: Database["public"]["Tables"]["radio_floor_leases"]["Row"];
        };
      };
      renew_radio_floor_atomic: {
        Args: {
          p_room_id: string;
          p_lease_id: string;
          p_ttl_seconds?: number;
        };
        Returns: {
          renewed: boolean;
          reason?: string;
          lease?: Database["public"]["Tables"]["radio_floor_leases"]["Row"];
        };
      };
      release_radio_floor_atomic: {
        Args: {
          p_room_id: string;
          p_lease_id?: string | null;
        };
        Returns: {
          released: boolean;
          was_idle?: boolean;
          reason?: string;
          participant_identity?: string | null;
        };
      };
      verify_radio_host_revoke: {
        Args: {
          p_room_id: string;
          p_target_user_id?: string | null;
        };
        Returns: {
          authorized: boolean;
          action: "kick_member" | "close_room";
          room_id: string;
          room_status: "active" | "closed";
          participant_identity?: string;
        };
      };
      verify_radio_self_leave_revocation: {
        Args: {
          p_room_id: string;
        };
        Returns: {
          authorized: boolean;
          room_id: string;
          room_status: "active" | "closed";
          participant_identity: string;
        };
      };
      get_active_radio_roster: {
        Args: {
          p_room_id: string;
        };
        Returns: {
          room_id: string;
          room_status: "active" | "closed";
          active_identities: string[];
        };
      };
    };
  };
}
