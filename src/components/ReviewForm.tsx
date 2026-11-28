import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getWhatsAppHref, hasWhatsApp } from "@/lib/site";
import { trackEvent } from "@/lib/analytics";

const fieldCls =
  "mt-2 w-full rounded-md border border-input bg-background px-3 py-2 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

type Status = "idle" | "sending" | "done" | "error";

/** Envia o depoimento para a API (/api/reviews). Fica pendente até a clínica aprovar. */
export const ReviewForm = () => {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [rating, setRating] = useState(5);
  const [text, setText] = useState("");
  const [website, setWebsite] = useState(""); // honeypot: campo oculto para robôs
  const [status, setStatus] = useState<Status>("idle");

  const fallbackHref = hasWhatsApp
    ? getWhatsAppHref(t("reviews.form.message", { name: name.trim(), rating: String(rating), text: text.trim() }))
    : "";

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setStatus("sending");
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), rating, text: text.trim(), website }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      trackEvent("review_form_submit", { rating: String(rating) });
      setName("");
      setText("");
      setRating(5);
      setStatus("done");
    } catch {
      setStatus("error");
    }
  };

  return (
    <form onSubmit={onSubmit} aria-labelledby="review-form-title" className="mt-10 max-w-[52ch] border-t border-border pt-8">
      <h3 id="review-form-title" className="font-display text-2xl text-foreground">
        {t("reviews.form.title")}
      </h3>
      <p className="mt-2 text-base text-muted-foreground">{t("reviews.form.intro")}</p>

      <div className="mt-6">
        <p className="text-sm font-medium text-foreground">{t("reviews.form.rating")}</p>
        <div className="mt-2 flex gap-1" role="radiogroup" aria-label={t("reviews.form.rating")}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={t("reviews.form.stars", { n })}
              onClick={() => setRating(n)}
              className="grid h-11 w-11 place-items-center rounded-full text-primary hover:bg-primary/10"
            >
              <Star className={`h-7 w-7 ${n <= rating ? "fill-current" : "opacity-30"}`} />
            </button>
          ))}
        </div>
      </div>

      <label className="mt-5 block text-sm font-medium text-foreground">
        {t("reviews.form.name")}
        <input
          type="text"
          required
          minLength={2}
          maxLength={60}
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("reviews.form.name_placeholder")}
          className={fieldCls}
        />
      </label>

      <label className="mt-5 block text-sm font-medium text-foreground">
        {t("reviews.form.text")}
        <textarea
          required
          minLength={10}
          maxLength={800}
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className={fieldCls}
        />
      </label>

      <div className="absolute -left-[9999px] h-0 w-0 overflow-hidden" aria-hidden="true">
        <label>
          Website
          <input
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
        </label>
      </div>

      <p className="mt-3 text-sm text-muted-foreground">{t("reviews.form.disclaimer")}</p>

      <Button
        type="submit"
        size="lg"
        disabled={status === "sending"}
        className="mt-6 h-12 rounded-full bg-primary px-7 text-base text-primary-foreground hover:bg-primary-dark"
      >
        {status === "sending" ? t("reviews.form.sending") : t("reviews.form.submit")}
      </Button>

      {status === "done" && (
        <p role="status" className="mt-4 text-base text-foreground">
          {t("reviews.form.success")}
        </p>
      )}
      {status === "error" && (
        <div role="alert" className="mt-4 space-y-2 text-base text-foreground">
          <p>{t("reviews.form.error")}</p>
          {fallbackHref && (
            <a href={fallbackHref} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2">
              {t("reviews.form.error_whatsapp")}
            </a>
          )}
        </div>
      )}
    </form>
  );
};
