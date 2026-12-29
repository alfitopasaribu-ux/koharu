import { encodeWav } from "./vad.js";
export function createCall(onStart, onTurn, onFailure) {
  let closed = false,
    ctx,
    stream,
    worklet,
    source;
  function stop() {
    closed = true;
    if (worklet) {
      worklet.port.onmessage = null;
      worklet.port.close();
      worklet.disconnect();
    }
    source?.disconnect();
    stream?.getTracks().forEach((track) => track.stop());
    if (ctx && ctx.state !== "closed") void ctx.close().catch(() => {});
  }
  const fail = () => {
    if (!closed) onFailure();
  };
  return {
    stop,
    playback(flag) {
      if (!closed) worklet?.port.postMessage(flag);
    },
    async begin() {
      ctx = new AudioContext({ latencyHint: "interactive" });
      await ctx.resume();
      if (closed) return;
      await ctx.audioWorklet.addModule("/microphone.js");
      if (closed) return;
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (closed) {
        stop();
        return;
      }
      stream.getAudioTracks()[0].onended = fail;
      source = ctx.createMediaStreamSource(stream);
      worklet = new AudioWorkletNode(ctx, "koharu-conversation", {
        outputChannelCount: [1],
      });
      worklet.onprocessorerror = fail;
      worklet.port.onmessage = ({ data }) => {
        if (closed) return;
        if (data.start) {
          onStart();
          return;
        }
        const wav = encodeWav(data.samples, data.rate);
        let raw = "";
        for (let i = 0; i < wav.length; i += 8192)
          raw += String.fromCharCode(...wav.subarray(i, i + 8192));
        onTurn({ audio: btoa(raw), mime: "audio/wav" });
      };
      source.connect(worklet).connect(ctx.destination);
    },
  };
}
