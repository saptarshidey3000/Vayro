import { LocalRoomRepository, IRoomRepository } from "../repositories/room-repository";

/**
 * Global Room Service Singleton (Phase 04)
 *
 * In Phase 04, defaults to `LocalRoomRepository`.
 * In Phase 05, this can be swapped or conditioned to `SupabaseRoomRepository`
 * without breaking consumers across the application.
 */
export const roomService: IRoomRepository = new LocalRoomRepository();

export * from "../repositories/room-repository";
