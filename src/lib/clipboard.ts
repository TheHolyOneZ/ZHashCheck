import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { toast } from "sonner";
import { errMsg } from "@/lib/format";

export async function copyText(text: string, label: string, quiet = false): Promise<boolean> {
  try {
    await writeText(text);
    if (!quiet) toast.success(`${label} copied`);
    return true;
  } catch (e) {
    toast.error(`Couldn't copy: ${errMsg(e)}`);
    return false;
  }
}
