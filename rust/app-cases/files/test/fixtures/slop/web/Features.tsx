import CountUp from "react-countup";
import { ArrowRight } from "lucide-react";

const features = [{ name: "Sync" }, { name: "Share" }];

export default function Features() {
  return (
    <section>
      <h2 className="text-5xl font-black">Plan. Track. Ship.</h2>
      <p>Click the button below to start your free trial.</p>
      <a href="/signup">Start free trial <ArrowRight className="ml-2 h-4 w-4" /></a>
      <p className="text-xs text-zinc-500">No credit card required.</p>
      <a href="/changelog">Changelog <span className="rounded-full bg-emerald-100 px-2 text-xs">New</span></a>
      <div className="rounded-xl border border-l-4 border-l-violet-500 p-4">Tip: invite your team.</div>
      <p className="mt-[13px]">Fast deploys — no config.</p>
      <CountUp end={10000} suffix="+" />
      {features.map((f, i) => (
        <div key={f.name}>
          <span className="font-mono text-sm">{String(i + 1).padStart(2, "0")}</span>
          <h3>{f.name}</h3>
        </div>
      ))}
    </section>
  );
}
