import * as AlertDialog from "@radix-ui/react-alert-dialog";
import { Slot } from "@radix-ui/react-slot";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { ButtonHTMLAttributes, ReactNode } from "react";

export function cn(...input: ClassValue[]) { return twMerge(clsx(input)); }
export function Button({ asChild, className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { asChild?: boolean }) {
  const Element = asChild ? Slot : "button";
  return <Element className={cn("mzg-button",className)} {...props} />;
}
export function Confirm({ trigger, title, description, cancel, confirm, onConfirm }: {trigger:ReactNode;title:string;description:string;cancel:string;confirm:string;onConfirm:()=>void}) {
  return <AlertDialog.Root>
    <AlertDialog.Trigger asChild>{trigger}</AlertDialog.Trigger>
    <AlertDialog.Portal><AlertDialog.Overlay className="dialog-overlay" /><AlertDialog.Content className="dialog">
      <AlertDialog.Title>{title}</AlertDialog.Title><AlertDialog.Description>{description}</AlertDialog.Description>
      <div className="toolbar"><AlertDialog.Cancel asChild><Button>{cancel}</Button></AlertDialog.Cancel><AlertDialog.Action asChild><Button className="primary" onClick={onConfirm}>{confirm}</Button></AlertDialog.Action></div>
    </AlertDialog.Content></AlertDialog.Portal>
  </AlertDialog.Root>;
}
