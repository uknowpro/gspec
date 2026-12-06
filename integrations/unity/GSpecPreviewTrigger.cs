using UnityEngine;

public sealed class GSpecPreviewTrigger : MonoBehaviour
{
    public GSpecPlayback[] players;

    private void Start()
    {
        foreach (var player in players)
            if (player != null) player.Play();
    }
}
