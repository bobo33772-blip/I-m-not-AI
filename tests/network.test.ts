import { describe, expect, it } from "vitest";
import { networkOf } from "../lib/network";
import { countReporters } from "../lib/rules";

it.each([
  ["203.0.113.7", "203.0.113.7"],
  ["::ffff:203.0.113.7", "203.0.113.7"],
  ["2001:db8:1:2:3:4:5:6", "2001:db8:1:2"],
  ["2001:0DB8:0001:0002::1", "2001:db8:1:2"],
  ["2001:db8::1", "2001:db8:0:0"],
  ["::1", "0:0:0:0"],
  [null, "unknown"],
])("%s의 네트워크는 %s", (ip, network) => expect(networkOf(ip)).toBe(network));

describe("신고한 사람 수", () => {
  it.each([
    ["서로 다른 사람", [["a", "1"], ["b", "2"], ["c", "3"]], 3],
    ["한 사람이 여러 번", [["a", "1"], ["a", "2"]], 1],
    ["같은 곳의 여러 계정", [["a", "1"], ["b", "1"], ["c", "1"]], 1],
    ["옮겨 다닌 사람과 이어진 계정", [["a", "1"], ["a", "2"], ["b", "2"]], 1],
    ["네트워크를 모르는 예전 신고", [["a"], ["b"], ["b"]], 2],
  ] as [string, [string, string?][], number][])("%s", (_, rows, people) =>
    expect(countReporters(rows.map(([reporterId, network]) => ({ reporterId, network })))).toBe(people));
});
