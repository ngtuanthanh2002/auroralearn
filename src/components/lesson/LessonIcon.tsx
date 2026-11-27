import { AudioLines, Hand, Hash, Layers, Music, Piano, type LucideProps } from "lucide-react";
import type { LessonIcon as Kind } from "@/lib/lessons";
import { cn } from "@/lib/cn";

export function LessonIcon({ kind, className, ...rest }: { kind: Kind } & LucideProps) {
  switch (kind) {
    case "keys":
      return <Piano className={className} {...rest} />;
    case "hand":
      return <Hand className={className} {...rest} />;
    case "hand-left":
      return <Hand className={cn("-scale-x-100", className)} {...rest} />;
    case "sharp":
      return <Hash className={className} {...rest} />;
    case "chord":
      return <Layers className={className} {...rest} />;
    case "beat":
      return <AudioLines className={className} {...rest} />;
    case "song":
      return <Music className={className} {...rest} />;
  }
}
