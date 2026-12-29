import { CONTACT_EMAIL, POLICY_DATE } from "@/lib/site";
import { TopBar } from "./TopBar";

/** 이용약관과 개인정보 처리방침의 틀. */
export function PolicyPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="screen">
      <TopBar title={title} />
      <main className="desk">
        <article className="policy">
          {children}
          <p className="small">{POLICY_DATE}부터 적용합니다.</p>
        </article>
      </main>
    </div>
  );
}

export function Contact() {
  return CONTACT_EMAIL ? (
    <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
  ) : (
    <b>(문의 이메일을 아직 넣지 않았습니다)</b>
  );
}
