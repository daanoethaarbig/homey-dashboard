using Microsoft.AspNetCore.SignalR;

namespace HomeyDash.Api.Homey;

/// <summary>
/// Server → client only. Events:
///   CapabilitiesChanged(CapabilityChange[] changes)
///   HomeyStatus(bool online)
/// </summary>
public class HomeyHub(HubConnectionCounter counter, HomeyPollSignal poll) : Hub
{
    public override Task OnConnectedAsync()
    {
        if (counter.Increment() == 1) poll.PollNow(); // first viewer: refresh right away
        return base.OnConnectedAsync();
    }

    public override Task OnDisconnectedAsync(Exception? exception)
    {
        counter.Decrement();
        return base.OnDisconnectedAsync(exception);
    }
}

public class HubConnectionCounter
{
    private int _count;
    public int Count => Volatile.Read(ref _count);
    public int Increment() => Interlocked.Increment(ref _count);
    public int Decrement() => Interlocked.Decrement(ref _count);
}

/// <summary>Lets other code wake the poller early, e.g. right after a device was switched.</summary>
public class HomeyPollSignal
{
    private readonly SemaphoreSlim _signal = new(0, 1);

    public void PollNow()
    {
        try { _signal.Release(); } catch (SemaphoreFullException) { /* already signalled */ }
    }

    public Task WaitAsync(TimeSpan timeout, CancellationToken ct) => _signal.WaitAsync(timeout, ct);
}
