-- Online-Räume: ein allgemeiner Mehrspieler-Raum für Partyspiele (später auch Trainings und weitere
-- Spiele). Jeder Spieler sitzt an seinem eigenen Gerät; die Eingabeart (Tippen, Kamera, Autodarts)
-- wählt jedes Gerät für sich (online_room_players.input_method), niemand zwingt sie dem anderen auf.
--
-- Aufbau:
--   online_rooms         eine Zeile je Raum: Einstellungen (config), ÖFFENTLICHER Spielzustand (state),
--                        Versionszähler und der Platz, der gerade dran ist (turn_seat).
--   online_room_players  die Plätze (seat 0..n-1): Mitglied oder Bot, Eingabeart.
--   online_room_secrets  GEHEIME Daten je Platz (Schlachtschiff-Flotte, Tresor-Code). Nur der Besitzer des
--                        Platzes (bei Bots der Gastgeber) darf lesen; nach Spielende kann sie jeder im Verein
--                        sehen (Aufdecken).
-- Schreiben läuft ausschließlich über die Funktionen unten. Wie bei online_matches vertraut der Server
-- dem vom Client berechneten neuen Zustand und prüft nur, dass der Aufrufer wirklich am Zug war.
-- Alles additiv und wiederholbar (if not exists / or replace).

create table if not exists public.online_rooms (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id),
  kind text not null default 'party' check (kind in ('party')),
  game text not null,
  status text not null default 'lobby' check (status in ('lobby', 'placing', 'active', 'finished', 'canceled')),
  host_user_id uuid not null references auth.users(id),
  max_seats int not null default 2 check (max_seats between 2 and 8),
  config jsonb not null default '{}'::jsonb,
  state jsonb,
  version int not null default 0,
  turn_seat int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_online_rooms_club_status on public.online_rooms(club_id, status);

create table if not exists public.online_room_players (
  room_id uuid not null references public.online_rooms(id) on delete cascade,
  -- (begin_online_room verschiebt die Nummern beim Durchnummerieren kurz um +100, daher keine obere Grenze)
  seat int not null check (seat >= 0),
  -- null = Bot (wirft der Gastgeber)
  user_id uuid references auth.users(id),
  name text not null,
  bot_level text check (bot_level in ('easy', 'medium', 'hard', 'elite', 'legendary')),
  input_method text not null default 'manual' check (input_method in ('manual', 'camera', 'autodarts')),
  -- true, sobald der Platz sein Geheimnis (Flotte/Code) abgelegt hat
  ready boolean not null default false,
  primary key (room_id, seat),
  unique (room_id, user_id),
  check ((user_id is null) = (bot_level is not null))
);

create index if not exists idx_online_room_players_user on public.online_room_players(user_id);

create table if not exists public.online_room_secrets (
  room_id uuid not null references public.online_rooms(id) on delete cascade,
  seat int not null,
  data jsonb not null,
  primary key (room_id, seat)
);

alter table public.online_rooms enable row level security;
alter table public.online_room_players enable row level security;
alter table public.online_room_secrets enable row level security;

-- Hilfsfunktionen als SECURITY DEFINER, damit die Policies sich nicht gegenseitig rekursiv lesen müssen.
create or replace function public.online_room_in_my_club(_room_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.online_rooms where id = _room_id and club_id = public.current_club_id());
$$;

create or replace function public.can_read_online_room_secret(_room_id uuid, _seat int)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.online_rooms r
    join public.online_room_players p on p.room_id = r.id and p.seat = _seat
    where r.id = _room_id
      and r.club_id = public.current_club_id()
      and (
        r.status = 'finished'
        or p.user_id = auth.uid()
        or (p.user_id is null and r.host_user_id = auth.uid())
      )
  );
$$;

revoke all on function public.online_room_in_my_club(uuid) from public, anon;
revoke all on function public.can_read_online_room_secret(uuid, int) from public, anon;
grant execute on function public.online_room_in_my_club(uuid) to authenticated;
grant execute on function public.can_read_online_room_secret(uuid, int) to authenticated;

drop policy if exists "Club members can view online rooms" on public.online_rooms;
create policy "Club members can view online rooms"
  on public.online_rooms for select to authenticated
  using (club_id = public.current_club_id());

drop policy if exists "Club members can view online room players" on public.online_room_players;
create policy "Club members can view online room players"
  on public.online_room_players for select to authenticated
  using (public.online_room_in_my_club(room_id));

drop policy if exists "Seat owners can read their online room secrets" on public.online_room_secrets;
create policy "Seat owners can read their online room secrets"
  on public.online_room_secrets for select to authenticated
  using (public.can_read_online_room_secret(room_id, seat));

revoke insert, update, delete on public.online_rooms from authenticated, anon;
revoke insert, update, delete on public.online_room_players from authenticated, anon;
revoke insert, update, delete, select on public.online_room_secrets from anon;
revoke insert, update, delete on public.online_room_secrets from authenticated;
revoke all on public.online_rooms from anon;
revoke all on public.online_room_players from anon;

-- ---------------------------------------------------------------------------------------------
-- Raum eröffnen: der Gastgeber sitzt auf Platz 0, optional folgen Bots; der Rest bleibt offen.
-- _bots: [{"name": "...", "level": "medium"}, ...]
create or replace function public.create_online_room(
  _game text,
  _config jsonb,
  _max_seats int,
  _my_name text,
  _bots jsonb default '[]'::jsonb
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_club uuid := public.current_club_id();
  v_me uuid := auth.uid();
  v_id uuid;
  v_bot jsonb;
  v_seat int := 1;
begin
  if v_me is null or v_club is null then raise exception 'Not signed in to a club'; end if;
  if not exists (select 1 from public.players where club_id = v_club and user_id = v_me) then
    raise exception 'You need a player profile in this club';
  end if;
  if _max_seats is null or _max_seats < 2 or _max_seats > 8 then raise exception 'Invalid seat count'; end if;
  if jsonb_array_length(coalesce(_bots, '[]'::jsonb)) + 1 > _max_seats then raise exception 'Too many bots'; end if;
  -- Alte, nie gestartete oder liegengebliebene eigene Räume räumen (ein offener Raum je Gastgeber).
  update public.online_rooms set status = 'canceled', updated_at = now()
    where host_user_id = v_me and (
      (status = 'lobby' and created_at < now() - interval '12 hours')
      or (status in ('placing', 'active') and updated_at < now() - interval '6 hours')
    );
  update public.online_rooms set status = 'canceled', updated_at = now()
    where host_user_id = v_me and status = 'lobby';

  insert into public.online_rooms (club_id, game, host_user_id, max_seats, config)
    values (v_club, _game, v_me, _max_seats, coalesce(_config, '{}'::jsonb))
    returning id into v_id;
  insert into public.online_room_players (room_id, seat, user_id, name)
    values (v_id, 0, v_me, left(coalesce(nullif(btrim(_my_name), ''), 'Spieler'), 30));
  for v_bot in select * from jsonb_array_elements(coalesce(_bots, '[]'::jsonb)) loop
    insert into public.online_room_players (room_id, seat, name, bot_level)
      values (v_id, v_seat, left(coalesce(nullif(btrim(v_bot->>'name'), ''), 'Bot'), 30), coalesce(v_bot->>'level', 'medium'));
    v_seat := v_seat + 1;
  end loop;
  return v_id;
end; $$;

-- Der kleinste freie Platz eines Raums (auch Lücken, die ein entfernter Platz hinterlässt); null = voll.
create or replace function public.online_room_free_seat(_room_id uuid, _max_seats int)
returns int language sql stable set search_path = public as $$
  select min(s) from generate_series(0, _max_seats - 1) s
  where not exists (select 1 from public.online_room_players p where p.room_id = _room_id and p.seat = s);
$$;
revoke all on function public.online_room_free_seat(uuid, int) from public, anon;
grant execute on function public.online_room_free_seat(uuid, int) to authenticated;

-- Dem Raum beitreten (nur solange er in der Lobby ist und Platz hat).
create or replace function public.join_online_room(_room_id uuid, _my_name text)
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_room record;
  v_seat int;
  v_me uuid := auth.uid();
begin
  select * into v_room from public.online_rooms where id = _room_id for update;
  if not found or v_room.club_id is distinct from public.current_club_id() then raise exception 'Room not found'; end if;
  if v_room.status <> 'lobby' then raise exception 'Room is not open'; end if;
  if not exists (select 1 from public.players where club_id = v_room.club_id and user_id = v_me) then
    raise exception 'You need a player profile in this club';
  end if;
  select seat into v_seat from public.online_room_players where room_id = _room_id and user_id = v_me;
  if found then return v_seat; end if;
  v_seat := public.online_room_free_seat(_room_id, v_room.max_seats);
  if v_seat is null then raise exception 'Room is full'; end if;
  insert into public.online_room_players (room_id, seat, user_id, name)
    values (_room_id, v_seat, v_me, left(coalesce(nullif(btrim(_my_name), ''), 'Spieler'), 30));
  update public.online_rooms set updated_at = now() where id = _room_id;
  return v_seat;
end; $$;

-- Die Lobby verlassen. Der Gastgeber beendet damit den ganzen Raum.
create or replace function public.leave_online_room(_room_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare v_room record;
begin
  select * into v_room from public.online_rooms where id = _room_id for update;
  if not found then return; end if;
  if v_room.status = 'lobby' and v_room.host_user_id <> auth.uid() then
    delete from public.online_room_players where room_id = _room_id and user_id = auth.uid();
    update public.online_rooms set updated_at = now() where id = _room_id;
  elsif v_room.host_user_id = auth.uid() and v_room.status in ('lobby', 'placing', 'active') then
    update public.online_rooms set status = 'canceled', updated_at = now() where id = _room_id;
  end if;
end; $$;

-- Gastgeber: einen Bot hinzufügen / einen Platz (Bot oder Mitspieler) in der Lobby freigeben.
create or replace function public.add_online_room_bot(_room_id uuid, _name text, _level text)
returns void
language plpgsql security definer set search_path = public as $$
declare v_room record; v_seat int;
begin
  select * into v_room from public.online_rooms where id = _room_id and host_user_id = auth.uid() and status = 'lobby' for update;
  if not found then raise exception 'Only the host can change an open room'; end if;
  v_seat := public.online_room_free_seat(_room_id, v_room.max_seats);
  if v_seat is null then raise exception 'Room is full'; end if;
  insert into public.online_room_players (room_id, seat, name, bot_level)
    values (_room_id, v_seat, left(coalesce(nullif(btrim(_name), ''), 'Bot'), 30), coalesce(_level, 'medium'));
  update public.online_rooms set updated_at = now() where id = _room_id;
end; $$;

-- Gastgeber: die Stärke (und den Anzeigenamen) eines Bot-Platzes in der Lobby ändern.
create or replace function public.set_online_room_bot_level(_room_id uuid, _seat int, _level text, _name text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if _level not in ('easy', 'medium', 'hard', 'elite', 'legendary') then raise exception 'Invalid bot level'; end if;
  if not exists (select 1 from public.online_rooms where id = _room_id and host_user_id = auth.uid() and status = 'lobby') then
    raise exception 'Only the host can change an open room';
  end if;
  update public.online_room_players
    set bot_level = _level, name = left(coalesce(nullif(btrim(_name), ''), name), 30)
    where room_id = _room_id and seat = _seat and user_id is null;
  update public.online_rooms set updated_at = now() where id = _room_id;
end; $$;

create or replace function public.remove_online_room_seat(_room_id uuid, _seat int)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.online_rooms where id = _room_id and host_user_id = auth.uid() and status = 'lobby') then
    raise exception 'Only the host can change an open room';
  end if;
  if _seat = 0 then raise exception 'The host seat cannot be removed'; end if;
  delete from public.online_room_players where room_id = _room_id and seat = _seat;
  update public.online_rooms set updated_at = now() where id = _room_id;
end; $$;

-- Die eigene Eingabeart wählen (jedes Gerät für sich; jederzeit änderbar).
create or replace function public.set_online_room_input(_room_id uuid, _method text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if _method not in ('manual', 'camera', 'autodarts') then raise exception 'Invalid input method'; end if;
  update public.online_room_players set input_method = _method where room_id = _room_id and user_id = auth.uid();
end; $$;

-- Ein Geheimnis ablegen (Flotte, Code). Besitzer des Platzes, bei Bots der Gastgeber.
create or replace function public.set_online_room_secret(_room_id uuid, _seat int, _data jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare v_room record; v_player record;
begin
  select * into v_room from public.online_rooms where id = _room_id and club_id = public.current_club_id();
  -- Nur in der Vorbereitung: in der Lobby sind die Plätze noch nicht endgültig nummeriert (begin_online_room).
  if not found or v_room.status <> 'placing' then raise exception 'Secrets can only be set while getting ready'; end if;
  select * into v_player from public.online_room_players where room_id = _room_id and seat = _seat;
  if not found then raise exception 'Seat not found'; end if;
  if v_player.user_id is distinct from auth.uid() and not (v_player.user_id is null and v_room.host_user_id = auth.uid()) then
    raise exception 'Not your seat';
  end if;
  insert into public.online_room_secrets (room_id, seat, data) values (_room_id, _seat, _data)
    on conflict (room_id, seat) do update set data = excluded.data;
  update public.online_room_players set ready = true where room_id = _room_id and seat = _seat;
  update public.online_rooms set updated_at = now() where id = _room_id;
end; $$;

-- Gastgeber: aus der Lobby in die Vorbereitung (jeder legt sein Geheimnis ab; ohne Geheimnisse sind alle sofort bereit).
-- Danach sind die Plätze durchnummeriert 0..n-1 ohne Lücke.
create or replace function public.begin_online_room(_room_id uuid, _needs_secrets boolean)
returns int
language plpgsql security definer set search_path = public as $$
declare v_room record; v_count int;
begin
  select * into v_room from public.online_rooms where id = _room_id and host_user_id = auth.uid() and status = 'lobby' for update;
  if not found then raise exception 'Only the host can start an open room'; end if;
  select count(*) into v_count from public.online_room_players where room_id = _room_id;
  if v_count < 2 then raise exception 'At least two players are needed'; end if;
  update public.online_room_players set seat = seat + 100 where room_id = _room_id;
  update public.online_room_players p set seat = (
    select count(*) from public.online_room_players q where q.room_id = p.room_id and q.seat < p.seat
  ) where p.room_id = _room_id;
  -- Immer in die Vorbereitung: der Raum ist damit für Nachzügler zu. Ohne Geheimnisse sind alle gleich bereit.
  update public.online_room_players set ready = not _needs_secrets where room_id = _room_id;
  update public.online_rooms set status = 'placing', updated_at = now() where id = _room_id;
  return v_count;
end; $$;

-- Gastgeber: das Spiel mit dem fertigen (öffentlichen) Startzustand beginnen.
create or replace function public.start_online_room(_room_id uuid, _state jsonb, _turn_seat int)
returns void
language plpgsql security definer set search_path = public as $$
declare v_room record; v_missing int;
begin
  select * into v_room from public.online_rooms where id = _room_id and host_user_id = auth.uid() and status = 'placing' for update;
  if not found then raise exception 'Only the host can start the game'; end if;
  select count(*) into v_missing from public.online_room_players where room_id = _room_id and not ready;
  if v_missing > 0 then raise exception 'Not everybody is ready'; end if;
  update public.online_rooms
    set status = 'active', state = _state, turn_seat = _turn_seat, version = 1, updated_at = now()
    where id = _room_id;
end; $$;

-- Zugprüfung: am Zug ist der Besitzer des Platzes turn_seat, bei einem Bot der Gastgeber.
create or replace function public.online_room_controls_turn(_room_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.online_rooms r
    join public.online_room_players p on p.room_id = r.id and p.seat = r.turn_seat
    where r.id = _room_id
      and (p.user_id = auth.uid() or (p.user_id is null and r.host_user_id = auth.uid()))
  );
$$;
revoke all on function public.online_room_controls_turn(uuid) from public, anon;
grant execute on function public.online_room_controls_turn(uuid) to authenticated;

-- Einen Zug einreichen. _expected_version: der Zustand, auf dem der Client gerechnet hat; hat sich der Raum
-- inzwischen verändert, wird abgelehnt ('stale') und der Client lädt neu.
create or replace function public.submit_online_room_state(
  _room_id uuid, _expected_version int, _state jsonb, _turn_seat int, _finished boolean default false
)
returns int
language plpgsql security definer set search_path = public as $$
declare v_room record; v_new int;
begin
  select * into v_room from public.online_rooms where id = _room_id and status = 'active' for update;
  if not found then raise exception 'Room not found or not active'; end if;
  if v_room.club_id is distinct from public.current_club_id() then raise exception 'Not in this club'; end if;
  if v_room.version <> _expected_version then raise exception 'stale'; end if;
  if not public.online_room_controls_turn(_room_id) then raise exception 'Not your turn'; end if;
  v_new := v_room.version + 1;
  update public.online_rooms
    set state = _state, turn_seat = _turn_seat, version = v_new,
        status = case when _finished then 'finished' else 'active' end, updated_at = now()
    where id = _room_id;
  return v_new;
end; $$;

-- Hat jemand 5 Minuten nicht gespielt, darf ein anderer Teilnehmer den Raum beenden.
create or replace function public.abort_idle_online_room(_room_id uuid)
returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.online_room_players where room_id = _room_id and user_id = auth.uid()) then return false; end if;
  update public.online_rooms set status = 'canceled', updated_at = now()
    where id = _room_id and status in ('placing', 'active') and updated_at < now() - interval '5 minutes';
  return found;
end; $$;

-- Schlachtschiff: was ein Schuss auf ein Feld verrät. Die Flotten bleiben geheim; verraten wird nur, was der
-- Schuss ohnehin für alle sichtbar macht: ob getroffen, welche Schiffe damit versenkt sind (samt Feldern) und ob
-- in einem anderen Ring derselben Zahl noch ein Schiff liegt ("heiß"). Nur wer am Zug ist, darf fragen.
-- _shots_before: die bisherigen Schüsse, der neue Schuss wird hier angehängt.
create or replace function public.online_room_probe_shot(_room_id uuid, _cell text, _shots_before text[])
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_shots text[];
  v_number text := substring(_cell from '^[0-9]+');
  v_secret record;
  v_ship jsonb;
  v_cells text[];
  v_covering jsonb := '[]'::jsonb;
  v_near boolean := false;
  v_near_seats int[] := '{}'::int[];
  v_sunk boolean;
begin
  if not exists (select 1 from public.online_rooms where id = _room_id and status = 'active' and club_id = public.current_club_id()) then
    raise exception 'Room not found or not active';
  end if;
  if not public.online_room_controls_turn(_room_id) then raise exception 'Not your turn'; end if;
  v_shots := array_append(coalesce(_shots_before, '{}'::text[]), _cell);
  for v_secret in select seat, data from public.online_room_secrets where room_id = _room_id order by seat loop
    for v_ship in select * from jsonb_array_elements(coalesce(v_secret.data->'ships', '[]'::jsonb)) loop
      select array_agg(c) into v_cells from jsonb_array_elements_text(v_ship) c;
      if _cell = any (v_cells) then
        v_sunk := v_cells <@ v_shots;
        v_covering := v_covering || jsonb_build_array(jsonb_build_object(
          'seat', v_secret.seat, 'sunk', v_sunk, 'cells', case when v_sunk then to_jsonb(v_cells) else null end));
      end if;
      if exists (
        select 1 from unnest(v_cells) c
        where substring(c from '^[0-9]+') = v_number and not (c = any (v_shots))
      ) then
        v_near := true;
        if not (v_secret.seat = any (v_near_seats)) then v_near_seats := array_append(v_near_seats, v_secret.seat); end if;
      end if;
    end loop;
  end loop;
  -- nearSeats: whose ships hide in another ring of the number (with friendly fire off the client ignores the shooter's own).
  return jsonb_build_object('cell', _cell, 'covering', v_covering, 'near', v_near, 'nearSeats', to_jsonb(v_near_seats));
end; $$;

do $$
declare f text;
begin
  foreach f in array array[
    'create_online_room(text, jsonb, int, text, jsonb)',
    'join_online_room(uuid, text)',
    'leave_online_room(uuid)',
    'add_online_room_bot(uuid, text, text)',
    'remove_online_room_seat(uuid, int)',
    'set_online_room_bot_level(uuid, int, text, text)',
    'set_online_room_input(uuid, text)',
    'set_online_room_secret(uuid, int, jsonb)',
    'begin_online_room(uuid, boolean)',
    'start_online_room(uuid, jsonb, int)',
    'submit_online_room_state(uuid, int, jsonb, int, boolean)',
    'abort_idle_online_room(uuid)',
    'online_room_probe_shot(uuid, text, text[])'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Echtzeit: Änderungen am Raum und an den Plätzen kommen bei allen Teilnehmern an.
do $$
begin
  alter publication supabase_realtime add table public.online_rooms;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.online_room_players;
exception when duplicate_object then null;
end $$;
