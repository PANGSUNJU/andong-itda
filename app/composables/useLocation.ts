import { ANDONG_ORIGIN, isInAndong } from '#shared/constants/location'

/**
 * ⚠️ 문구가 아니라 **키**를 담는다. 화면이 `t.location[...]`으로 옮긴다.
 *
 *    완성된 문장을 담아 두면 언어를 바꿔 같은 화면을 열었을 때 이 상태만
 *    이전 언어로 남는다. `useState`는 라우트 이동으로 초기화되지 않기 때문이다.
 *    위치를 다시 잡기 전까지 영문 화면에 국문 안내가 붙어 있게 된다. → ADR-031
 */
type LocationLabel = 'origin' | 'current'
type LocationReason = 'unsupported' | 'outside' | 'denied'

interface LocationState {
  lat: number
  lng: number
  label: LocationLabel
  /** 실제 GPS 좌표인지, 대체 원점인지 */
  isFallback: boolean
  /** 폴백일 때 그 이유. 화면이 문구로 옮긴다. */
  reason: LocationReason | null
}

/**
 * 현재 위치 — 안동역 폴백을 기본값으로 둔다
 *
 * 기본값이 폴백인 이유는 SSR 때문이다. 서버에는 위치가 없으므로 첫 렌더는
 * 반드시 안동역 기준이 된다. 그 뒤 브라우저에서 좌표가 잡히면 갱신된다.
 * 빈 화면을 보여주고 권한 응답을 기다리지 않는다. → ADR-012
 *
 * 안동 밖 좌표도 폴백으로 되돌린다. 서울에서 접속한 사람에게
 * "가장 가까운 정류장 78km"는 정보가 아니다.
 */
export function useLocation() {
  const state = useState<LocationState>('location', () => ({
    lat: ANDONG_ORIGIN.lat,
    lng: ANDONG_ORIGIN.lng,
    label: 'origin',
    isFallback: true,
    reason: null,
  }))

  const locating = useState('location-pending', () => false)

  /**
   * 안동역 원점으로 되돌리고 이유를 남긴다.
   *
   * ⚠️ `reason`만 바꾸고 좌표를 두면 안 된다. 한 번 위치를 잡은 뒤 홈을 다시 열 때
   *    안동 밖이거나 시간 초과가 나면, 안내줄은 "안동역을 기준으로 보여드리고 있어요"라고
   *    말하는데 목록은 **예전 좌표**로 계산되고 있었다. 제목도 label이 'current'로 남아
   *    "지금 이 근처예요"라고 했다. 안내줄이 말하는 기준과 실제 기준을 하나로 맞춘다.
   */
  function fallBack(reason: LocationReason) {
    state.value = {
      lat: ANDONG_ORIGIN.lat,
      lng: ANDONG_ORIGIN.lng,
      label: 'origin',
      isFallback: true,
      reason,
    }
  }

  /**
   * @param fresh 사용자가 "내 위치로 다시"를 눌렀을 때 true. 브라우저가 들고 있는
   *   5분짜리 캐시 좌표를 쓰지 않는다.
   *
   * ⚠️ 첫 진입은 캐시를 써도 된다 — 빨리 그리는 편이 낫다. 하지만 다시 시도에서
   *    캐시를 쓰면 안동에 돌아와 버튼을 눌러도 5분 동안 직전 좌표(안동 밖)가 그대로
   *    돌아와 "안동이 아니신 것 같아요"가 풀리지 않는다. 실측(Chromium): 좌표를 바꾼 뒤
   *    `maximumAge: 300000`으로 다시 물으면 바뀌기 전 좌표가 온다.
   */
  function locate(fresh = false) {
    if (!import.meta.client || !navigator.geolocation) {
      state.value.reason = 'unsupported'
      return
    }

    locating.value = true

    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        locating.value = false

        if (!isInAndong(coords.latitude, coords.longitude)) {
          fallBack('outside')
          return
        }

        state.value = {
          lat: coords.latitude,
          lng: coords.longitude,
          label: 'current',
          isFallback: false,
          reason: null,
        }
      },
      () => {
        locating.value = false
        // 거부·실패를 구분하지 않는다. 사용자가 할 일은 어느 쪽이든 같다.
        fallBack('denied')
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: fresh ? 0 : 5 * 60 * 1000 },
    )
  }

  /**
   * 지도에 찍어도 되는 좌표. 안동 안에서 실제로 잡혔을 때만 값이 있다.
   *
   * `label === 'current'`가 곧 "안동 안에서 방금 잡힌 좌표"다 — `isInAndong()`을
   * 통과해야만 그 값이 되고, 안동 밖·실패는 `fallBack`이 'origin'으로 되돌린다.
   * 그래서 여기서 경계나 `reason`을 다시 보지 않는다.
   */
  const me = computed(() =>
    state.value.label === 'current' ? { lat: state.value.lat, lng: state.value.lng } : null,
  )

  return { location: state, locating, locate, me }
}
