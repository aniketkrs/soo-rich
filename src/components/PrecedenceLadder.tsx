const ORDER_STEPS = [
  "1 Distress",
  "2 Abuse",
  "3 Spam",
  "4 Safety",
  "5 Commercial",
  "6 STOP",
  "7 Low conf (<0.6)",
  "8 Pincode",
  "9 Intent score",
];

export function PrecedenceLadder() {
  return (
    <div
      aria-label="Hard rule precedence order"
      className="rounded-2xl border border-[#F4E8D6]/12 bg-[#0F0D27] px-4 py-3 space-y-2"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#BCE5D4] mr-1">
          Rule order:
        </span>
        {ORDER_STEPS.map((step, i) => (
          <span key={step} className="inline-flex items-center gap-1.5">
            <span className="rounded-md border border-[#F4E8D6]/12 bg-[#FFF6E7]/5 px-2 py-0.5 font-mono text-[10px] text-[#EDE3D6]">
              {step}
            </span>
            {i < ORDER_STEPS.length - 1 && (
              <span aria-hidden="true" className="text-[10px] text-[#9E98B8]">→</span>
            )}
          </span>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#F3CD87] mr-1">
          Overrides:
        </span>
        <span className="rounded-md border border-[#E07A68]/45 bg-[#E07A68]/14 px-2.5 py-0.5 font-mono text-[10px] text-[#F2A799]">
          Late delivery outranks reminder
        </span>
        <span className="rounded-md border border-[#F3CD87]/40 bg-[#F3CD87]/14 px-2.5 py-0.5 font-mono text-[10px] text-[#F8D89B]">
          Stock gap cancels reorder pitch
        </span>
        <span className="rounded-md border border-[#B8A7D9]/40 bg-[#B8A7D9]/14 px-2.5 py-0.5 font-mono text-[10px] text-[#D2C6EA]">
          Problem reply pauses nurture automatically
        </span>
      </div>
    </div>
  );
}
