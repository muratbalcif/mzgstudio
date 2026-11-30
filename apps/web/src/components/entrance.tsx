"use client";

import { LazyMotion, m, useReducedMotion } from "framer-motion";

const loadFeatures = () => import("./motion-features").then((module) => module.default);

export function Entrance({ children }: { children: React.ReactNode }) {
  const reduce = useReducedMotion();
  return <LazyMotion features={loadFeatures} strict>
    <m.div initial={false} animate={reduce ? undefined : { y: [8, 0] }} transition={{ duration: 0.55 }}>
      {children}
    </m.div>
  </LazyMotion>;
}
