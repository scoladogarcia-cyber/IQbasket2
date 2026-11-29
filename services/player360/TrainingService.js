/**
 * Player 360 Training Core + External Development service.
 *
 * Responsibilities:
 * - isolate persistence/RPC details from UI;
 * - keep team-season scope explicit on every operation;
 * - expose read models convenient for responsive views;
 * - never perform authorization decisions only in the client.
 *
 * Backend RLS/RPC functions remain authoritative.
 */

function assertClient(client) {
  if (!client || typeof client.from !== "function" || typeof client.rpc !== "function") {
    throw new Error("TrainingService: cliente de datos no disponible.");
  }
}

function assertRequired(value, label) {
  if (value === null || value === undefined || value === "") {
    throw new Error(`TrainingService: ${label} es obligatorio.`);
  }
  return value;
}

function normalizeArray(value) {
  return Array.isArray(value) ? value : [];
}

function groupBy(items, key) {
  return normalizeArray(items).reduce((map, item) => {
    const value = String(item?.[key] || "");
    if (!map.has(value)) map.set(value, []);
    map.get(value).push(item);
    return map;
  }, new Map());
}

export class TrainingService {
  constructor(supabaseClient = null) {
    this.supabase = supabaseClient?.supabase || supabaseClient?.default || supabaseClient;
    this._capabilities = null;
  }

  _assertReady() {
    assertClient(this.supabase);
  }

  async getCapabilities({ force = false } = {}) {
    this._assertReady();
    if (this._capabilities && !force) return this._capabilities;

    const { data, error } = await this.supabase.rpc("iq_v4_training_capabilities");
    if (error) throw error;

    this._capabilities = data || {
      ready: false,
      training_core: false,
      external_development: false
    };

    return this._capabilities;
  }

  async listActivityTypes({
    teamSeasonId,
    module = null,
    includeInactive = false
  } = {}) {
    this._assertReady();
    assertRequired(teamSeasonId, "teamSeasonId");

    let query = this.supabase
      .from("player360_activity_types")
      .select("id,team_season_id,module,code,name,category,description,is_active,sort_order")
      .eq("team_season_id", teamSeasonId)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });

    if (module) query = query.eq("module", String(module).toUpperCase());
    if (!includeInactive) query = query.eq("is_active", true);

    const { data, error } = await query;
    if (error) throw error;
    return normalizeArray(data);
  }

  async listSessions({
    teamSeasonId,
    fromDate = null,
    toDate = null,
    includeArchived = false,
    allAccessible = false,
    limit = 100
  } = {}) {
    this._assertReady();
    assertRequired(teamSeasonId, "teamSeasonId");

    let query = this.supabase
      .from("training_sessions")
      .select("*")
      .order("session_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(Math.max(1, Math.min(Number(limit) || 100, 500)));

    if (!allAccessible) query = query.eq("team_season_id", teamSeasonId);
    if (fromDate) query = query.gte("session_date", fromDate);
    if (toDate) query = query.lte("session_date", toDate);
    if (!includeArchived) query = query.neq("status", "ARCHIVED");

    const { data: sessions, error: sessionsError } = await query;
    if (sessionsError) throw sessionsError;

    const normalizedSessions = normalizeArray(sessions);
    if (!normalizedSessions.length) return [];

    const sessionIds = normalizedSessions.map(row => row.id).filter(Boolean);

    const [blocksResult, participantsResult] = await Promise.all([
      this.supabase
        .from("training_blocks")
        .select("*")
        .in("training_session_id", sessionIds)
        .order("block_order", { ascending: true }),
      this.supabase
        .from("training_participants")
        .select("*")
        .in("training_session_id", sessionIds)
        .order("created_at", { ascending: true })
    ]);

    if (blocksResult.error) throw blocksResult.error;
    if (participantsResult.error) throw participantsResult.error;

    const blocksBySession = groupBy(blocksResult.data, "training_session_id");
    const participantsBySession = groupBy(
      participantsResult.data,
      "training_session_id"
    );

    return normalizedSessions.map(session => ({
      ...session,
      blocks: blocksBySession.get(String(session.id)) || [],
      participants: participantsBySession.get(String(session.id)) || []
    }));
  }

  async createSession({
    teamSeasonId,
    sessionDate,
    title,
    objective = null,
    notes = null,
    durationMinutes = null,
    intensity = null,
    startTime = null,
    endTime = null,
    blocks = [],
    participants = [],
    focusCodes = [],
    cloneSourceId = null,
    entryMode = "QUICK",
    sessionKind = "TEAM",
    completeOnSave = undefined
  } = {}) {
    this._assertReady();
    assertRequired(teamSeasonId, "teamSeasonId");
    assertRequired(sessionDate, "sessionDate");
    assertRequired(title, "title");
    // V55 UI always sends at least one focus. Keep the legacy service contract
    // available for older callers/tests and unclassified historical workflows:
    // absence of focus data must not be silently invented.
    if (!Array.isArray(focusCodes) || focusCodes.length === 0) {
      const { data, error } = await this.supabase.rpc(
        "iq_v4_create_training_session",
        {
          p_team_season_id: teamSeasonId,
          p_session_date: sessionDate,
          p_title: title,
          p_objective: objective,
          p_duration_minutes: durationMinutes,
          p_intensity: intensity,
          p_start_time: startTime,
          p_end_time: endTime,
          p_blocks: normalizeArray(blocks),
          p_participants: normalizeArray(participants)
        }
      );
      if (error) throw error;
      return data;
    }

    const { data, error } = await this.supabase.rpc(
      completeOnSave===undefined?"iq_v65_create_training_session":"iq_v90_create_training_record",
      {
        p_team_season_id: teamSeasonId,
        p_session_date: sessionDate,
        p_title: title,
        p_objective: objective,
        p_notes: notes,
        p_duration_minutes: durationMinutes,
        p_intensity: intensity,
        p_start_time: startTime,
        p_end_time: endTime,
        p_blocks: normalizeArray(blocks),
        p_participants: normalizeArray(participants),
        p_focus_codes: focusCodes,
        p_clone_source_id: cloneSourceId,
        p_entry_mode: String(entryMode || "QUICK").toUpperCase(),
        p_kind: String(sessionKind || "TEAM").toUpperCase(),
        ...(completeOnSave===undefined?{}:{p_complete:Boolean(completeOnSave)})
      }
    );

    if (error) throw error;
    return data;
  }

  /**
   * Updates the editable metadata of an existing team training session.
   *
   * The browser never mutates `training_sessions` directly. The V15 RPC keeps
   * the active team-season context explicit and reuses the canonical V4 update
   * boundary for authorization, roster/date validation and duration rules.
   * A database trigger independently enforces the duration invariant so stale
   * clients cannot persist contradictory start/end/duration values.
   */
  async updateSession({
    trainingSessionId,
    teamSeasonId,
    sessionDate,
    title,
    objective = null,
    durationMinutes = null,
    intensity = null,
    startTime = null,
    endTime = null
  } = {}) {
    this._assertReady();
    assertRequired(trainingSessionId, "trainingSessionId");
    assertRequired(teamSeasonId, "teamSeasonId");
    assertRequired(sessionDate, "sessionDate");
    assertRequired(title, "title");

    // When both clock values exist the server is the sole duration authority.
    // A standalone duration is only sent for sessions without explicit times.
    const serverDuration = startTime && endTime ? null : durationMinutes;

    const { data: updatedId, error } = await this.supabase.rpc(
      "iq_v15_update_training_session",
      {
        p_training_session_id: trainingSessionId,
        p_team_season_id: teamSeasonId,
        p_session_date: sessionDate,
        p_title: title,
        p_objective: objective,
        p_start_time: startTime,
        p_end_time: endTime,
        p_duration_minutes: serverDuration,
        p_intensity: intensity
      }
    );

    if (error) throw error;

    // Preserve the existing service contract: callers receive the refreshed row,
    // while every mutation remains behind the authoritative RPC boundary.
    const { data, error: fetchError } = await this.supabase
      .from("training_sessions")
      .select("*")
      .eq("id", updatedId || trainingSessionId)
      .eq("team_season_id", teamSeasonId)
      .single();

    if (fetchError) throw fetchError;
    return data;
  }

  /**
   * Creates or updates one training block without replacing the rest of the
   * session structure. This minimizes accidental data loss during corrections.
   */
  async saveBlock({
    trainingSessionId,
    blockId = null,
    blockOrder = 1,
    title,
    activityCode = null,
    objective = null,
    durationMinutes = null,
    intensity = null
  } = {}) {
    this._assertReady();
    assertRequired(trainingSessionId, "trainingSessionId");
    assertRequired(title, "title");

    const payload = {
      training_session_id: trainingSessionId,
      block_order: Math.max(1, Number(blockOrder) || 1),
      title,
      activity_code: activityCode,
      objective,
      duration_minutes: durationMinutes,
      intensity
    };

    let query;
    if (blockId) {
      query = this.supabase
        .from("training_blocks")
        .update(payload)
        .eq("id", blockId)
        .eq("training_session_id", trainingSessionId);
    } else {
      query = this.supabase
        .from("training_blocks")
        .insert(payload);
    }

    const { data, error } = await query.select("*").single();
    if (error) throw error;
    return data;
  }

  /**
   * Deletes a block entered by mistake. The parent session and all other blocks
   * remain intact; RLS validates authorization through the parent session.
   */
  async deleteBlock({
    trainingSessionId,
    blockId
  } = {}) {
    this._assertReady();
    assertRequired(trainingSessionId, "trainingSessionId");
    assertRequired(blockId, "blockId");

    const { error } = await this.supabase
      .from("training_blocks")
      .delete()
      .eq("id", blockId)
      .eq("training_session_id", trainingSessionId);

    if (error) throw error;
    return true;
  }

  async setParticipant({
    trainingSessionId,
    playerId,
    attendanceStatus,
    participatedMinutes = null,
    rpe = null,
    notes = null
  } = {}) {
    this._assertReady();
    assertRequired(trainingSessionId, "trainingSessionId");
    assertRequired(playerId, "playerId");
    assertRequired(attendanceStatus, "attendanceStatus");

    const { data, error } = await this.supabase.rpc(
      "iq_v4_set_training_participant",
      {
        p_training_session_id: trainingSessionId,
        p_player_id: playerId,
        p_attendance_status: String(attendanceStatus).toUpperCase(),
        p_participated_minutes: participatedMinutes,
        p_rpe: rpe,
        p_notes: notes
      }
    );

    if (error) throw error;
    return data;
  }

  /**
   * Removes an accidentally assigned participant from a training session.
   * Absence/excused cases should use setParticipant instead; this method is for
   * correcting roster-entry mistakes so attendance denominators remain truthful.
   */
  async removeParticipant({
    trainingSessionId,
    teamSeasonId,
    playerId
  } = {}) {
    this._assertReady();
    assertRequired(trainingSessionId, "trainingSessionId");
    assertRequired(teamSeasonId, "teamSeasonId");
    assertRequired(playerId, "playerId");

    const { error } = await this.supabase
      .from("training_participants")
      .delete()
      .eq("training_session_id", trainingSessionId)
      .eq("team_season_id", teamSeasonId)
      .eq("player_id", playerId);

    if (error) throw error;
    return true;
  }

  async archiveSession(trainingSessionId) {
    this._assertReady();
    assertRequired(trainingSessionId, "trainingSessionId");

    const { data, error } = await this.supabase.rpc(
      "iq_v4_archive_training_session",
      {
        p_training_session_id: trainingSessionId
      }
    );

    if (error) throw error;
    return Boolean(data);
  }

  async listExternalDevelopment({
    teamSeasonId,
    playerId = null,
    fromDate = null,
    toDate = null,
    limit = 100
  } = {}) {
    this._assertReady();
    assertRequired(teamSeasonId, "teamSeasonId");

    let query = this.supabase
      .from("external_development_sessions")
      .select("*")
      .eq("team_season_id", teamSeasonId)
      .order("activity_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(Math.max(1, Math.min(Number(limit) || 100, 500)));

    if (playerId) query = query.eq("player_id", playerId);
    if (fromDate) query = query.gte("activity_date", fromDate);
    if (toDate) query = query.lte("activity_date", toDate);

    const { data, error } = await query;
    if (error) throw error;
    return normalizeArray(data);
  }

  async createExternalDevelopment({
    teamSeasonId,
    playerId,
    activityDate,
    title,
    activityCode = null,
    activityTypeId = null,
    providerType = null,
    providerName = null,
    objective = null,
    durationMinutes = null,
    intensity = null,
    rpe = null,
    sourceType = "EXTERNAL_COACH",
    notes = null,
    provenance = {},
    metadata = {}
  } = {}) {
    this._assertReady();
    assertRequired(teamSeasonId, "teamSeasonId");
    assertRequired(playerId, "playerId");
    assertRequired(activityDate, "activityDate");
    assertRequired(title, "title");

    const { data, error } = await this.supabase.rpc(
      "iq_v4_create_external_development",
      {
        p_team_season_id: teamSeasonId,
        p_player_id: playerId,
        p_activity_date: activityDate,
        p_title: title,
        p_activity_code: activityCode,
        p_activity_type_id: activityTypeId,
        p_provider_type: providerType,
        p_provider_name: providerName,
        p_objective: objective,
        p_duration_minutes: durationMinutes,
        p_intensity: intensity,
        p_rpe: rpe,
        p_source_type: sourceType,
        p_notes: notes,
        p_provenance: provenance && typeof provenance === "object" ? provenance : {},
        p_metadata: metadata && typeof metadata === "object" ? metadata : {}
      }
    );

    if (error) throw error;
    return data;
  }

  /**
   * Corrects an existing external-development / technification record.
   * Authorization is enforced by the existing team-season RLS policies.
   */
  async updateExternalDevelopment({
    externalSessionId,
    teamSeasonId,
    playerId,
    activityDate,
    title,
    activityCode = null,
    providerType = null,
    providerName = null,
    objective = null,
    durationMinutes = null,
    intensity = null,
    rpe = null,
    notes = null
  } = {}) {
    this._assertReady();
    assertRequired(externalSessionId, "externalSessionId");
    assertRequired(teamSeasonId, "teamSeasonId");
    assertRequired(playerId, "playerId");
    assertRequired(activityDate, "activityDate");
    assertRequired(title, "title");

    const { data, error } = await this.supabase
      .from("external_development_sessions")
      .update({
        player_id: playerId,
        activity_date: activityDate,
        title,
        activity_code: activityCode,
        provider_type: providerType,
        provider_name: providerName,
        objective,
        duration_minutes: durationMinutes,
        intensity,
        rpe,
        notes
      })
      .eq("id", externalSessionId)
      .eq("team_season_id", teamSeasonId)
      .select("*")
      .single();

    if (error) throw error;
    return data;
  }
}

export default TrainingService;
