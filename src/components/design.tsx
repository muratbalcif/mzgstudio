import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { markPath } from "../lib/brand";

export function Mark({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 96 96" fill="none" aria-hidden="true">
    <path d={markPath} fill="currentColor" fillRule="evenodd" />
  </svg>;
}

export function Brand({ href = "#top" }: { href?: string }) {
  return <a href={href} className="brand"><span className="brand-mark"><Mark /></span><span>MZG<span className="brand-studio"> Studio</span></span></a>;
}

export function ButtonLink({ variant = "primary", className = "", ...props }: ComponentPropsWithoutRef<"a"> & { variant?: "primary" | "secondary" }) {
  return <a {...props} className={`button button-${variant} ${className}`} />;
}

export function Badge({ children }: { children: ReactNode }) {
  return <p className="badge"><span aria-hidden="true" />{children}</p>;
}

export function Card({ className = "", ...props }: ComponentPropsWithoutRef<"article">) {
  return <article {...props} className={`card ${className}`} />;
}

export function SectionHeader({ id, label, title, description }: { id?: string; label?: string; title: string; description?: string }) {
  return <div className="section-heading">
    {label && <Badge>{label}</Badge>}
    <h2 id={id}>{title}</h2>
    {description && <p>{description}</p>}
  </div>;
}
