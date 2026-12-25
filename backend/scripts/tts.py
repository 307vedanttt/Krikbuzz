import asyncio
import sys
import edge_tts


async def main() -> None:
    if len(sys.argv) < 2:
        sys.exit(1)

    text = sys.argv[1].strip()
    voice = sys.argv[2] if len(sys.argv) > 2 and sys.argv[2] else "en-US-GuyNeural"
    rate = sys.argv[3] if len(sys.argv) > 3 and sys.argv[3] else "+14%"
    pitch = sys.argv[4] if len(sys.argv) > 4 and sys.argv[4] else "+3Hz"
    volume = sys.argv[5] if len(sys.argv) > 5 and sys.argv[5] else "+0%"

    comm = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch, volume=volume)
    chunks = []
    async for msg in comm.stream():
        if msg.get("type") == "audio":
            chunks.append(msg["data"])

    audio_bytes = b"".join(chunks)
    if not audio_bytes:
        sys.exit(2)

    sys.stdout.buffer.write(audio_bytes)
    sys.stdout.buffer.flush()


if __name__ == "__main__":
    asyncio.run(main())
