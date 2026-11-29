"use client";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <main>
      <h1>Something tore in the wrong place.</h1>
      <button type="button" onClick={() => reset()}>
        Try again
      </button>
    </main>
  );
}
