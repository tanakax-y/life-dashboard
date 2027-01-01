-- 満足度を、人生曲線の「そのときの気持ち」と同じ −5（とても不満）〜 0（ふつう）〜 +5（とても満足）にそろえる
-- 経歴（ld_career.satisfaction）：1〜10 を 1→−5 … 5→−1、6→+1 … 10→+5 に直す。順番と差はそのままで、1つずつ対応するので元にも戻せる
-- ライフバランス（ld_wheel.scores）は jsonb で範囲の決まりはなく、これまでの記録もないので、変換は要らない
-- 2回流すと値が壊れるので、2回目は最初の drop constraint（if exists なし）で止まるよう、新しい制約は別の名前にする
-- 画面の側（−5〜+5 で読み書きする版）の公開と同時に流す
begin;
alter table public.ld_career drop constraint ld_career_satisfaction_check;
update public.ld_career set satisfaction = case when satisfaction <= 5 then satisfaction - 6 else satisfaction - 5 end where satisfaction is not null;
alter table public.ld_career add constraint ld_career_satisfaction_range check (satisfaction between -5 and 5);
comment on column public.ld_career.satisfaction is '満足度 −5（とても不満）〜 0（ふつう）〜 +5（とても満足）。未入力は null';
commit;
