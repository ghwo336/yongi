import { act, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { ReadState } from "./ReadState";

const skeleton = <Text testID="sk">뼈대</Text>;
const pending = { isPending: true, isError: false, refetch: () => undefined };
const loaded = { isPending: false, isError: false, refetch: () => undefined };

const tick = (ms: number) => act(async () => void jest.advanceTimersByTime(ms));

describe("ReadState 뼈대 (DR-91)", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  test("300ms 안에 끝나면 뼈대도 점도 없이 바로 내용", async () => {
    const { rerender } = await render(
      <ReadState query={pending} hasData={false} skeleton={skeleton}>
        <Text>내용</Text>
      </ReadState>,
    );
    await tick(299);
    expect(screen.queryByTestId("sk")).toBeNull();
    await rerender(
      <ReadState query={loaded} hasData skeleton={skeleton}>
        <Text>내용</Text>
      </ReadState>,
    );
    expect(screen.getByText("내용")).toBeTruthy();
    expect(screen.queryByTestId("sk")).toBeNull();
  });

  test("300ms를 넘으면 뼈대, 데이터가 와도 뜬 지 500ms는 둔다", async () => {
    const { rerender } = await render(
      <ReadState query={pending} hasData={false} skeleton={skeleton}>
        <Text>내용</Text>
      </ReadState>,
    );
    await tick(300);
    expect(screen.getByTestId("sk")).toBeTruthy();
    expect(screen.queryByTestId("content-loading")).toBeNull();
    await tick(100);
    await rerender(
      <ReadState query={loaded} hasData skeleton={skeleton}>
        <Text>내용</Text>
      </ReadState>,
    );
    expect(screen.getByTestId("sk")).toBeTruthy();
    expect(screen.queryByText("내용")).toBeNull();
    await tick(400);
    expect(screen.queryByTestId("sk")).toBeNull();
    expect(screen.getByText("내용")).toBeTruthy();
  });

  test("뼈대를 안 주면 지금처럼 300ms 뒤 가운데 점", async () => {
    await render(
      <ReadState query={pending} hasData={false}>
        <Text>내용</Text>
      </ReadState>,
    );
    await tick(300);
    expect(screen.getByTestId("content-loading")).toBeTruthy();
  });

  test("읽기 실패는 뼈대 대신 실패 모양", async () => {
    await render(
      <ReadState query={{ isPending: false, isError: true, isFetching: false, refetch: () => undefined }} hasData={false} skeleton={skeleton}>
        <Text>내용</Text>
      </ReadState>,
    );
    expect(screen.getByTestId("content-fail")).toBeTruthy();
    expect(screen.queryByTestId("sk")).toBeNull();
  });
});
