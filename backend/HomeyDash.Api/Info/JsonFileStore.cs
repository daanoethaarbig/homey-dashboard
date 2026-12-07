using System.Text.Json;

namespace HomeyDash.Api.Info;

/// <summary>A small JSON file in the data directory, read once and changed copy-on-write.</summary>
public class JsonFileStore<T> where T : class, new()
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true };
    private readonly string _path;
    private readonly Lock _lock = new();
    private T? _cached;

    protected JsonFileStore(string dataDirectory, string fileName)
    {
        Directory.CreateDirectory(dataDirectory);
        _path = Path.Combine(dataDirectory, fileName);
    }

    public T Get()
    {
        lock (_lock)
        {
            if (_cached != null) return _cached;
            try { _cached = File.Exists(_path) ? JsonSerializer.Deserialize<T>(File.ReadAllText(_path), Json) : null; }
            catch (JsonException) { _cached = null; }
            return _cached ??= new T();
        }
    }

    /// <summary>Changes a copy and saves it, so readers never see a half-changed list.</summary>
    public T Update(Action<T> change)
    {
        lock (_lock)
        {
            var copy = JsonSerializer.Deserialize<T>(JsonSerializer.Serialize(Get(), Json), Json)!;
            change(copy);
            var tmp = _path + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(copy, Json));
            File.Move(tmp, _path, overwrite: true);
            return _cached = copy;
        }
    }
}
