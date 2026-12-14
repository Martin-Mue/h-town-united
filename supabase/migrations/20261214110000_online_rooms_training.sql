-- Online-Trainingsduell: dieselbe Übung, jeder spielt sie auf seinem eigenen Gerät (Tippen oder Kamera) und
-- der Raum zeigt live den Stand aller. Baut auf online_rooms (20261214100000_online_rooms.sql) auf.
-- Anders als bei den Partyspielen wird nicht abwechselnd geworfen: jeder Platz schreibt nur seinen EIGENEN
-- Fortschritt (online_room_progress), der Raum ist beendet, sobald alle fertig sind.
-- Alles additiv und wiederholbar.

alter table public.online_rooms drop constraint if exists online_rooms_kind_check;
alter table public.online_rooms add constraint online_rooms_kind_check check (kind in ('party', 'training'));

create table if not exists public.online_room_progress (
  room_id uuid not null references public.online_rooms(id) on delete cascade,
  seat int not null,
  -- frei: {"darts": n, "value": x, "higherIsBetter": bool, "label": "..."}, vom Client gefüllt
  data jsonb not null default '{}'::jsonb,
  finished boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (room_id, seat)
);

alter table public.online_room_progress enable row level security;

drop policy if exists "Club members can view online room progress" on public.online_room_progress;
create policy "Club members can view online room progress"
  on public.online_room_progress for select to authenticated
  using (public.online_room_in_my_club(room_id));

revoke insert, update, delete on public.online_room_progress from authenticated, anon;
revoke all on public.online_room_progress from anon;

-- Trainingsraum eröffnen (der Gastgeber sitzt auf Platz 0; keine Bots).
create or replace function public.create_online_training_room(
  _drill text, _config jsonb, _max_seats int, _my_name text
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_club uuid := public.current_club_id();
  v_me uuid := auth.uid();
  v_id uuid;
begin
  if v_me is null or v_club is null then raise exception 'Not signed in to a club'; end if;
  if not exists (select 1 from public.players where club_id = v_club and user_id = v_me) then
    raise exception 'You need a player profile in this club';
  end if;
  if _max_seats is null or _max_seats < 2 or _max_seats > 8 then raise exception 'Invalid seat count'; end if;
  update public.online_rooms set status = 'canceled', updated_at = now()
    where host_user_id = v_me and kind = 'training' and status = 'lobby';
  insert into public.online_rooms (club_id, kind, game, host_user_id, max_seats, config)
    values (v_club, 'training', _drill, v_me, _max_seats, coalesce(_config, '{}'::jsonb))
    returning id into v_id;
  insert into public.online_room_players (room_id, seat, user_id, name)
    values (v_id, 0, v_me, left(coalesce(nullif(btrim(_my_name), ''), 'Spieler'), 30));
  return v_id;
end; $$;

-- Den eigenen Fortschritt melden. Ist _finished gesetzt und sind alle Plätze fertig, ist der Raum beendet.
create or replace function public.submit_online_room_progress(_room_id uuid, _data jsonb, _finished boolean default false)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room record;
  v_seat int;
  v_open int;
begin
  select * into v_room from public.online_rooms where id = _room_id and kind = 'training' and status = 'active' for update;
  if not found or v_room.club_id is distinct from public.current_club_id() then raise exception 'Room not found or not active'; end if;
  select seat into v_seat from public.online_room_players where room_id = _room_id and user_id = auth.uid();
  if not found then raise exception 'Not a player in this room'; end if;
  insert into public.online_room_progress (room_id, seat, data, finished, updated_at)
    values (_room_id, v_seat, coalesce(_data, '{}'::jsonb), coalesce(_finished, false), now())
    on conflict (room_id, seat) do update
      set data = excluded.data, finished = excluded.finished, updated_at = now()
      -- A finished run is final: nobody can improve the reported result afterwards.
      where not online_room_progress.finished;
  update public.online_rooms set updated_at = now() where id = _room_id;
  select count(*) into v_open
    from public.online_room_players p
    left join public.online_room_progress g on g.room_id = p.room_id and g.seat = p.seat
    where p.room_id = _room_id and not coalesce(g.finished, false);
  if v_open = 0 then
    update public.online_rooms set status = 'finished', updated_at = now() where id = _room_id;
  end if;
end; $$;

revoke all on function public.create_online_training_room(text, jsonb, int, text) from public, anon;
revoke all on function public.submit_online_room_progress(uuid, jsonb, boolean) from public, anon;
grant execute on function public.create_online_training_room(text, jsonb, int, text) to authenticated;
grant execute on function public.submit_online_room_progress(uuid, jsonb, boolean) to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.online_room_progress;
exception when duplicate_object then null;
end $$;
