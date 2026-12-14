using System.Collections.Concurrent;
using System.Text.RegularExpressions;
using Academy.Rules;

namespace Academy.Api;

/// <summary>
/// Expedition mode: a seeded, procedurally generated 9x9 station. The map is a pure function of
/// (difficulty, seed, GeneratorVersion), so the session only needs its board ID to rebuild the exact same map
/// after a reload or an API restart. Every candidate is checked by breadth-first search before it is served:
/// the exit must be reachable after collecting every energy core, and the budget must allow that route.
/// </summary>
public static partial class Expedition
{
    public const string Kind = "expedition";
    public const int Size = 9;

    /// <summary>Bump only when the generator changes: a new version gives different maps for the same seeds.</summary>
    public const int GeneratorVersion = 1;

    private const int MaxAttempts = 5000;
    private static readonly string[] Order = ["easy", "medium", "hard"];
    private static readonly ConcurrentDictionary<string, Board> Cache = new();

    /// <summary>
    /// Difficulty is set by the map itself: more walls, more cores and a longer shortest route. A map below
    /// MinShortest is rejected, so the easy/medium/hard labels always match the actual solution length.
    /// </summary>
    public sealed record Level(int WallTarget, int CoreCount, int MinShortest, int Slack);

    public static readonly IReadOnlyDictionary<string, Level> Levels = new Dictionary<string, Level>
    {
        ["easy"] = new(WallTarget: 10, CoreCount: 2, MinShortest: 14, Slack: 6),
        ["medium"] = new(WallTarget: 16, CoreCount: 3, MinShortest: 18, Slack: 4),
        ["hard"] = new(WallTarget: 22, CoreCount: 4, MinShortest: 22, Slack: 3),
    };

    [GeneratedRegex("^expedition-(easy|medium|hard)-([0-9]{1,19})$")]
    private static partial Regex IdPattern();

    public static string NewBoardId(string difficulty, long seed) => $"expedition-{difficulty}-{seed}";

    public static bool TryParse(string id, out string difficulty, out long seed)
    {
        difficulty = "";
        seed = 0;
        var match = IdPattern().Match(id);
        if (!match.Success || !long.TryParse(match.Groups[2].Value, out seed)) return false;
        difficulty = match.Groups[1].Value;
        return true;
    }

    /// <summary>Resolves an expedition board ID to its validated map (cached: the same ID is the same map).</summary>
    public static Board? Resolve(string id) =>
        TryParse(id, out var difficulty, out var seed) ? Cache.GetOrAdd(id, _ => Generate(difficulty, seed)) : null;

    /// <summary>Generates the map for a seed. Deterministic: the same inputs always give the same board.</summary>
    public static Board Generate(string difficulty, long seed)
    {
        var level = Levels[difficulty];
        var rng = new SplitMix64(unchecked((ulong)seed) * 31UL + (ulong)Array.IndexOf(Order, difficulty) + (ulong)GeneratorVersion * 1_000_003UL);
        for (var attempt = 0; attempt < MaxAttempts; attempt += 1)
        {
            var candidate = Build(rng, level);
            var shortest = ShortestWin(candidate.Walls, candidate.Start, candidate.Exit, candidate.Treasures);
            if (shortest < 0 || shortest < level.MinShortest) continue;
            var budget = shortest + level.Slack;
            var name = $"Expedition {difficulty} | seed {seed} | shortest {shortest} | budget {budget}";
            return new Board(
                Id: NewBoardId(difficulty, seed),
                Name: name,
                Width: Size,
                Height: Size,
                Start: candidate.Start,
                Walls: candidate.Walls,
                Treasures: candidate.Treasures,
                Exit: candidate.Exit,
                InitialMoves: budget);
        }
        throw new InvalidOperationException($"No valid {difficulty} map was found for seed {seed}.");
    }

    private sealed record Candidate(Position Start, Position Exit, List<Position> Walls, List<Treasure> Treasures);

    private static Candidate Build(SplitMix64 rng, Level level)
    {
        var start = new Position(0, rng.Next(Size));
        var exit = new Position(Size - 1, rng.Next(Size));
        var walls = new HashSet<(int X, int Y)>();

        // Wall segments of length 2-4 make corridors, dead ends and alternative routes, not scattered noise.
        for (var guard = 0; guard < 400 && walls.Count < level.WallTarget; guard += 1)
        {
            var horizontal = rng.Next(2) == 0;
            var length = 2 + rng.Next(3);
            var x = rng.Next(Size);
            var y = rng.Next(Size);
            for (var i = 0; i < length && walls.Count < level.WallTarget; i += 1)
            {
                var cell = horizontal ? (x + i, y) : (x, y + i);
                if (cell.Item1 < 0 || cell.Item2 < 0 || cell.Item1 >= Size || cell.Item2 >= Size) continue;
                if (cell == (start.X, start.Y) || cell == (exit.X, exit.Y)) continue;
                walls.Add(cell);
            }
        }

        var open = new List<(int X, int Y)>();
        for (var y = 0; y < Size; y += 1)
        {
            for (var x = 0; x < Size; x += 1)
            {
                if (walls.Contains((x, y)) || (x, y) == (start.X, start.Y) || (x, y) == (exit.X, exit.Y)) continue;
                open.Add((x, y));
            }
        }
        for (var i = open.Count - 1; i > 0; i -= 1)
        {
            var j = rng.Next(i + 1);
            (open[i], open[j]) = (open[j], open[i]);
        }
        var treasures = open.Take(level.CoreCount)
            .Select((cell, index) => new Treasure($"t{index + 1}", cell.X, cell.Y, 10))
            .ToList();

        return new Candidate(start, exit, walls.Select(w => new Position(w.X, w.Y)).ToList(), treasures);
    }

    /// <summary>
    /// Breadth-first search over (position, collected cores), with the same rules as Rules.EvaluateMove:
    /// walls and edges block, a core scores on entry, and the win needs the exit with every core collected.
    /// Returns the fewest moves to win, or -1 when no route wins.
    /// </summary>
    public static int ShortestWin(IReadOnlyList<Position> walls, Position start, Position exit, IReadOnlyList<Treasure> treasures)
    {
        var blocked = new HashSet<(int, int)>(walls.Select(w => (w.X, w.Y)));
        var coreAt = new Dictionary<(int, int), int>();
        for (var i = 0; i < treasures.Count; i += 1) coreAt[(treasures[i].X, treasures[i].Y)] = i;
        var full = (1 << treasures.Count) - 1;

        var queue = new Queue<(int X, int Y, int Mask, int Depth)>();
        var seen = new HashSet<(int, int, int)>();
        queue.Enqueue((start.X, start.Y, 0, 0));
        seen.Add((start.X, start.Y, 0));
        int[][] steps = [[0, -1], [1, 0], [0, 1], [-1, 0]];
        while (queue.Count > 0)
        {
            var (x, y, mask, depth) = queue.Dequeue();
            foreach (var step in steps)
            {
                var nx = x + step[0];
                var ny = y + step[1];
                if (nx < 0 || ny < 0 || nx >= Size || ny >= Size || blocked.Contains((nx, ny))) continue;
                var nextMask = coreAt.TryGetValue((nx, ny), out var index) ? mask | (1 << index) : mask;
                if (nx == exit.X && ny == exit.Y && nextMask == full) return depth + 1;
                if (seen.Add((nx, ny, nextMask))) queue.Enqueue((nx, ny, nextMask, depth + 1));
            }
        }
        return -1;
    }
}

/// <summary>Small, fast, seeded generator (SplitMix64). Same seed, same sequence, on any machine.</summary>
internal sealed class SplitMix64(ulong seed)
{
    private ulong state = seed;

    public ulong NextULong()
    {
        var z = state += 0x9E3779B97F4A7C15UL;
        z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9UL;
        z = (z ^ (z >> 27)) * 0x94D049BB133111EBUL;
        return z ^ (z >> 31);
    }

    /// <summary>A number from 0 to max - 1.</summary>
    public int Next(int max) => (int)(NextULong() % (ulong)max);
}
