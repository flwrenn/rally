import { type SubmitEvent, useRef, useState } from "react";

/**
 * Sends a form once at a time and keeps what to say about it. `send` answers what to show when
 * the entries were not saved.
 */
export function useSubmit(send: (form: FormData) => Promise<string | undefined>) {
  const [notice, setNotice] = useState<string>();
  // A second submit can arrive before the disabled fieldset is rendered.
  const sending = useRef(false);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true;
    const form = new FormData(event.currentTarget);
    setNotice("Saving…");
    try {
      setNotice(await send(form));
    } finally {
      sending.current = false;
    }
  }
  return { notice, submit };
}
