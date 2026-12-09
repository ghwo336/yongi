import { createContext } from "react";

/**
 * 묶음(ListGroup) 안 줄이 덮개를 그릴 모양 (DR-92). 첫 줄은 위 두 모서리, 끝 줄은 아래 두 모서리가 묶음 모서리 값이고
 * 한 줄뿐이면 네 모서리 모두다. inset은 묶음 안쪽 옆 여백: 덮개가 묶음 끝까지 닿도록 줄이 그만큼 넓어진다.
 * 혼자 모서리가 있는 줄(자기 style에 borderRadius)은 이것을 쓰지 않고 자기 값을 쓴다.
 */
export type RowCorners = { top: number; bottom: number; inset: number };

export const RowCornersContext = createContext<RowCorners | undefined>(undefined);
