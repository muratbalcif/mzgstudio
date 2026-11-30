"use client";

import { motion, useReducedMotion } from "framer-motion";

export function Entrance({ children }: { children: React.ReactNode }) {
  const reduce = useReducedMotion();
  return <motion.div initial={false} animate={reduce ? undefined : { y: [8, 0] }} transition={{ duration: 0.55 }}>
    {children}
  </motion.div>;
}
