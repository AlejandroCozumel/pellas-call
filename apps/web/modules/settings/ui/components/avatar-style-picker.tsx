"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "@workspace/backend/_generated/api";
import { DicebearAvatar, AVATAR_STYLES, type AvatarStyleKey } from "@workspace/ui/components/dicebear-avatar";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { CheckIcon, SaveIcon } from "lucide-react";
import { toast } from "sonner";

const SAMPLE_SEEDS = ["alice", "bob", "carol", "dave"];

const STYLE_LABELS: Record<AvatarStyleKey, string> = {
  adventurer: "Adventurer",
  adventurerNeutral: "Adventurer Neutral",
  avataaars: "Avataaars",
  avataaarsNeutral: "Avataaars Neutral",
  bigEars: "Big Ears",
  bigEarsNeutral: "Big Ears Neutral",
  bigSmile: "Big Smile",
  bottts: "Bottts",
  botttsNeutral: "Bottts Neutral",
  croodles: "Croodles",
  croodlesNeutral: "Croodles Neutral",
  dylan: "Dylan",
  funEmoji: "Fun Emoji",
  glass: "Glass",
  icons: "Icons",
  identicon: "Identicon",
  initials: "Initials",
  lorelei: "Lorelei",
  loreleiNeutral: "Lorelei Neutral",
  micah: "Micah",
  miniavs: "Miniavs",
  notionists: "Notionists",
  notionistsNeutral: "Notionists Neutral",
  openPeeps: "Open Peeps",
  personas: "Personas",
  pixelArt: "Pixel Art",
  pixelArtNeutral: "Pixel Art Neutral",
  rings: "Rings",
  shapes: "Shapes",
  thumbs: "Thumbs",
  toonHead: "Toon Head",
};

const ALL_STYLES = Object.keys(AVATAR_STYLES) as AvatarStyleKey[];

interface AvatarStylePickerProps {
  initialStyle?: string;
}

export const AvatarStylePicker = ({ initialStyle = "micah" }: AvatarStylePickerProps) => {
  const [selected, setSelected] = useState(initialStyle);
  const [isSaving, setIsSaving] = useState(false);
  const upsert = useMutation(api.private.appearanceSettings.upsert);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await upsert({ avatarStyle: selected });
      toast.success("Avatar style saved.");
    } catch {
      toast.error("Failed to save avatar style.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
        {ALL_STYLES.map((styleKey) => {
          const isSelected = selected === styleKey;
          return (
            <button
              key={styleKey}
              type="button"
              onClick={() => setSelected(styleKey)}
              className={cn(
                "relative flex flex-col items-center gap-3 rounded-xl border-2 bg-background p-4 text-left transition-all hover:border-primary/50 hover:shadow-sm",
                isSelected
                  ? "border-primary shadow-md"
                  : "border-border",
              )}
            >
              {isSelected && (
                <div className="absolute top-2 right-2 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                  <CheckIcon className="size-3" />
                </div>
              )}
              <div className="flex gap-1.5">
                {SAMPLE_SEEDS.map((seed) => (
                  <DicebearAvatar
                    key={seed}
                    seed={seed}
                    size={28}
                    style={styleKey}
                  />
                ))}
              </div>
              <span className="text-center text-xs font-medium leading-tight">
                {STYLE_LABELS[styleKey]}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex justify-end">
        <Button onClick={handleSave} disabled={isSaving}>
          <SaveIcon className="size-4" />
          {isSaving ? "Saving..." : "Save"}
        </Button>
      </div>
    </div>
  );
};
