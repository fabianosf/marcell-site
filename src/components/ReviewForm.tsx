import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { getWhatsAppHref, hasWhatsApp } from "@/lib/site";
import { trackEvent } from "@/lib/analytics";

const fieldCls =
  "mt-2 w-full rounded-md border border-input bg-background px-3 py-2 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Formulário de depoimento: envia para o WhatsApp da clínica (sem backend). */
export const ReviewForm = () => {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [rating, setRating] = useState("5");
  const [text, setText] = useState("");

  if (!hasWhatsApp) return null;

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const message = t("reviews.form.message", {
      name: name.trim(),
      rating,
      text: text.trim(),
    });
    trackEvent("review_form_submit", { rating });
    window.open(getWhatsAppHref(message), "_blank", "noopener,noreferrer");
  };

  return (
    <form
      onSubmit={onSubmit}
      aria-labelledby="review-form-title"
      className="mt-14 max-w-[52ch] border-t border-border pt-10"
    >
      <h3 id="review-form-title" className="font-display text-2xl text-foreground">
        {t("reviews.form.title")}
      </h3>
      <p className="mt-2 text-base text-muted-foreground">{t("reviews.form.intro")}</p>

      <div className="mt-6 grid gap-5 sm:grid-cols-[1fr_11rem]">
        <label className="block text-sm font-medium text-foreground">
          {t("reviews.form.name")}
          <input
            type="text"
            required
            maxLength={60}
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("reviews.form.name_placeholder")}
            className={fieldCls}
          />
        </label>
        <label className="block text-sm font-medium text-foreground">
          {t("reviews.form.rating")}
          <select value={rating} onChange={(e) => setRating(e.target.value)} className={fieldCls}>
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={String(n)}>
                {t("reviews.form.stars", { n })}
              </option>
            ))}
          </select>
        </label>
      </div>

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

      <p className="mt-3 text-sm text-muted-foreground">{t("reviews.form.disclaimer")}</p>

      <Button
        type="submit"
        size="lg"
        className="mt-6 h-12 rounded-full bg-primary px-7 text-base text-primary-foreground hover:bg-primary-dark"
      >
        {t("reviews.form.submit")}
      </Button>
    </form>
  );
};
