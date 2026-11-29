import Link from "next/link";

export default function NotFound() {
  return (
    <main>
      <h1>This page fell through the rift.</h1>
      <p>
        <Link href="/">Back to the desk</Link>
      </p>
    </main>
  );
}
