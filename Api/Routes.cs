using System.Text.Json;
using Academy.Rules;

namespace Academy.Api;

/// <summary>HTTP handlers. Routes parse bodies and choose responses; rules and storage are injected.</summary>
public static class Routes
{
    public static void Map(WebApplication app)
    {
        app.MapGet("/api/boards/{id}", GetBoard);
        app.MapPost("/api/sessions", Create);
        app.MapGet("/api/sessions/{id}", Get);
        app.MapPost("/api/sessions/{id}/actions", Act);
        app.MapPost("/api/sessions/{id}/hint", Hint);
    }

    public static IResult GetBoard(string id, HttpContext context) =>
        Boards.Resolve(id) is { } board
            ? Results.Json(board, SessionMapping.Json)
            : Error(context, 404, "NOT_FOUND", "Board not found");

    /// <summary>POST /api/sessions { "boardId": "reference" } -> 201 + Location + envelope.</summary>
    public static async Task<IResult> Create(HttpContext context, IGameRules rules, ISessionStore store)
    {
        // Supplied board validation.
        var body = await RequestParser.ReadObjectAsync(context);
        if (body is null) return Error(context, 400, "INVALID_REQUEST", "Body must be a JSON object.");
        if (!RequestParser.TryGetString(body.Value, "boardId", out var boardId))
            return Error(context, 400, "INVALID_REQUEST", "boardId must be a string.");
        // Expedition: a new seeded map per session. The seed is part of the board ID, so reloads rebuild the same map.
        if (boardId == Expedition.Kind)
        {
            var difficulty = RequestParser.TryGetString(body.Value, "difficulty", out var requested) ? requested : "medium";
            if (!Expedition.Levels.ContainsKey(difficulty))
                return Error(context, 400, "INVALID_REQUEST", "difficulty must be easy, medium or hard.");
            boardId = Expedition.NewBoardId(difficulty, Random.Shared.NextInt64(1, long.MaxValue));
        }

        var newBoard = Boards.Resolve(boardId);
        if (newBoard is null) return Error(context, 404, "NOT_FOUND", "Board not found");

        var session = new Session(Guid.NewGuid().ToString("N"), boardId, rules.Start(newBoard));

        await store.SaveAsync(session);
        return Results.Created($"/api/sessions/{session.SessionId}", session);
    }

    /// <summary>GET /api/sessions/{id} -> 200 envelope or 404 NOT_FOUND.</summary>
    public static async Task<IResult> Get(string id, HttpContext context, ISessionStore store)
    {
        var session = await store.LoadAsync(id);
        return session is null
            ? Error(context, 404, "NOT_FOUND", "Session not found")
            : Results.Ok(session);
    }

    /// <summary>POST /api/sessions/{id}/actions { "type": "move", "direction": "east" }.</summary>
    public static async Task<IResult> Act(
        string id, HttpContext context, IGameRules rules, ISessionStore store, TrainingFailures failures)
    {
        // Supplied input-shape validation: string type "move" and a known direction.
        var body = await RequestParser.ReadObjectAsync(context);
        if (body is null
            || !RequestParser.TryGetString(body.Value, "type", out var type) || type != "move"
            || !RequestParser.TryGetString(body.Value, "direction", out var direction)
            || !Academy.Rules.Rules.Directions.ContainsKey(direction))
        {
            return Error(context, 400, "INVALID_REQUEST", "Expected { \"type\": \"move\", \"direction\": \"north|east|south|west\" }.");
        }

        // Supplied load of the authoritative session.
        var session = await store.LoadAsync(id);
        if (session is null) return Error(context, 404, "NOT_FOUND", "Session not found");

        // Supplied training-failure flag (TRAINING_FAILURES=1 and X-Training-Failure: after-write).
        var failAfterWrite = failures.Requested(context);

        var board = Boards.Resolve(session.BoardId) ?? ReferenceBoard.Value;
        var result = rules.Apply(board, session.State, new MoveAction(type, direction));

        if (!result.Accepted) return Error(context, 409, result.Reason!, RejectionMessage(board, session.State, direction));

        var updated = session with { State = result.State };
        await store.SaveAsync(updated, failAfterWrite);
        return Results.Ok(updated);
    }

    /// <summary>
    /// POST /api/sessions/{id}/hint: loads the authoritative session and forwards only that board and
    /// state to the Week 3 hint server. Any client-supplied state in the body is ignored. Advice never
    /// applies an action, so nothing is saved here.
    /// </summary>
    public static async Task<IResult> Hint(string id, HttpContext context, ISessionStore store, HintClient hints)
    {
        var session = await store.LoadAsync(id);
        if (session is null) return Error(context, 404, "NOT_FOUND", "Session not found");

        var board = Boards.Resolve(session.BoardId) ?? ReferenceBoard.Value;
        var stateVersion = board.InitialMoves - session.State.MovesRemaining;
        var reply = await hints.AskAsync(board, session.State, stateVersion, context.TraceIdentifier);
        if (reply is null)
            return Error(context, 503, "HINT_UNAVAILABLE", "The hint service is unavailable; game state is unchanged.");

        reply["requestId"] = context.TraceIdentifier;
        return Results.Json(reply);
    }

    /// <summary>Every error carries code, message and the request's correlation ID.</summary>
    /// <summary>
    /// G3: says why a move was blocked. The public code stays ILLEGAL_ACTION (the contract); the message
    /// names the cause by checking where the move would land: off the board, or onto a barrier.
    /// </summary>
    internal static string RejectionMessage(Board board, GameState state, string direction)
    {
        var (dx, dy) = Academy.Rules.Rules.Directions[direction];
        int x = state.Position.X + dx, y = state.Position.Y + dy;
        bool offBoard = x < 0 || y < 0 || x >= board.Width || y >= board.Height;
        return offBoard
            ? "The explorer cannot leave the station. No move was spent; your position is unchanged."
            : "A barrier blocks that way. No move was spent; your position is unchanged.";
    }

    public static IResult Error(HttpContext context, int status, string code, string message) =>
        Results.Json(new ErrorBody(code, message, context.TraceIdentifier), SessionMapping.Json, statusCode: status);
}

/// <summary>Supplied parser: reads a JSON object body and checks field kinds.</summary>
public static class RequestParser
{
    public static async Task<JsonElement?> ReadObjectAsync(HttpContext context)
    {
        try
        {
            using var doc = await JsonDocument.ParseAsync(context.Request.Body);
            return doc.RootElement.ValueKind == JsonValueKind.Object ? doc.RootElement.Clone() : null;
        }
        catch (JsonException)
        {
            return null; // broken JSON (for example a lone "{") is a 400, not a 500
        }
    }

    public static bool TryGetString(JsonElement body, string name, out string value)
    {
        value = "";
        if (!body.TryGetProperty(name, out var prop) || prop.ValueKind != JsonValueKind.String) return false;
        value = prop.GetString()!;
        return true;
    }
}
