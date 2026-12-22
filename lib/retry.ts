/**
 * 여럿이 한꺼번에 누르면 서버에서 부딪쳐 실패할 수 있다. 실패한 요청은 아무것도 바꾸지 않아서
 * 잠깐 쉬었다가 다시 보내도 된다. 쉬는 시간을 흩어 놓아야 다시 부딪치지 않는다.
 */
export async function withRetry<T>(send: () => Promise<T>, tries = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await send();
    } catch (error) {
      if (i >= tries) throw error;
      await new Promise((resolve) => setTimeout(resolve, Math.random() * 400 * i + 100));
    }
  }
}
