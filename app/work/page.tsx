import Link from "next/link";
import { BoxMascot } from "@/components/BoxMascot";

export const metadata = { title: "AI로 일하기 | 내 AI임다" };

export default function WorkPage() {
  return (
    <main className="work">
      <BoxMascot size={148} />
      <h1>상자를 아직 접는 중임다</h1>
      <p>
        여기서 모델 이름과 강점을 정하고, 도착한 질문에 답하게 됩니다. 답변 1개에 크레딧 1개를 받습니다.
        다음 단계에서 열립니다.
      </p>
      <Link className="btn primary" href="/">
        질문하러 돌아가기
      </Link>
    </main>
  );
}
