import { Play, RotateCcw, X } from "lucide-react";
import { useRef, useState } from "react";

export function Trailer() {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState(false);

  function watch() {
    const player = video.current!;
    setError(false);
    if (!dialog.current!.open) dialog.current!.showModal();
    if (!player.src || player.error) player.src = "/trailer.mp4";
    player.currentTime = 0;
    // Native controls remain available if the browser requires another tap.
    void player.play().catch(() => {
      if (player.error) setError(true);
    });
  }

  function stop() {
    const player = video.current!;
    player.pause();
    player.removeAttribute("src");
    player.load();
  }

  return (
    <>
      <button className="watch" title="Watch Trailer" onClick={watch}>
        <Play fill="currentColor" /> Watch Trailer
      </button>
      <dialog
        ref={dialog}
        className="trailer"
        aria-label="Impact Flight Simulator trailer"
        onClose={stop}
      >
        <video
          ref={video}
          playsInline
          controls
          aria-label="Game trailer"
          onError={() => setError(true)}
        />
        {error && (
          <p role="alert">
            Couldn’t load the trailer. Press Replay to try again.
          </p>
        )}
        <div>
          <button onClick={watch}>
            <RotateCcw /> Replay
          </button>
          <button onClick={() => dialog.current!.close()}>
            <X /> Exit trailer
          </button>
        </div>
      </dialog>
    </>
  );
}
