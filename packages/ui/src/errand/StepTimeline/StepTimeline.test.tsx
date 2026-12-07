import { fontFamilyFor } from "../../Text";
import { render, screen } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color, species } from "../../tokens";
import { weight } from "../../typography";
import { StepTimeline } from "./StepTimeline";

const steps = [
  { label: "쓸 돈 정함", at: "오후 5:24", state: "done" as const },
  { label: "가게가 확인함", at: "오후 5:31", state: "now" as const },
  { label: "방문", state: "todo" as const },
];

describe("StepTimeline", () => {
  test("목록이고 줄마다 이름과 시간이 읽힌다", async () => {
    await render(<StepTimeline steps={steps} />);
    expect(screen.getByTestId("step-timeline").props.accessibilityRole).toBe("list");
    expect(screen.getAllByTestId("step-timeline-item")).toHaveLength(3);
    expect(screen.getByLabelText("쓸 돈 정함, 오후 5:24")).toBeTruthy();
    expect(screen.getByLabelText("방문")).toBeTruthy();
  });

  test("상태 낱말을 받으면 줄마다 이름, 상태, 시간 순으로 읽힌다", async () => {
    await render(<StepTimeline steps={steps} stateLabels={{ done: "끝남", now: "지금", todo: "아직" }} />);
    expect(screen.getByLabelText("쓸 돈 정함, 끝남, 오후 5:24")).toBeTruthy();
    expect(screen.getByLabelText("가게가 확인함, 지금, 오후 5:31")).toBeTruthy();
    expect(screen.getByLabelText("방문, 아직")).toBeTruthy();
  });

  test("끝남은 채운 점, 지금은 꽃색 점과 600, 아직은 빈 점과 회색 글", async () => {
    await render(<StepTimeline steps={steps} />);
    expect(screen.getByTestId("step-dot-done", HIDDEN)).toHaveStyle({ backgroundColor: color.ink });
    expect(screen.getByTestId("step-dot-now", HIDDEN)).toHaveStyle({ backgroundColor: species.flower.accent });
    expect(screen.getByTestId("step-dot-todo", HIDDEN)).toHaveStyle({ borderColor: color.chevron });
    expect(screen.getByText("가게가 확인함")).toHaveStyle({ fontFamily: fontFamilyFor(weight.semibold)});
    expect(screen.getByText("방문")).toHaveStyle({ color: color.muted });
  });

  test("시간이 없으면 시간 글을 그리지 않는다", async () => {
    await render(<StepTimeline steps={[{ label: "방문", state: "todo" }]} />);
    expect(screen.getByText("방문")).toBeTruthy();
    expect(screen.queryByText(/오후/)).toBeNull();
  });

  test("줄마다 statusLabel이 stateLabels보다 앞선다 (DR-37)", async () => {
    await render(
      <StepTimeline
        stateLabels={{ done: "끝남", now: "지금", todo: "아직" }}
        steps={[
          { label: "방문", state: "todo", statusLabel: "예정" },
          { label: "확인", state: "now" },
        ]}
      />,
    );
    expect(screen.getByLabelText("방문, 예정")).toBeTruthy();
    expect(screen.getByLabelText("확인, 지금")).toBeTruthy();
  });
});
