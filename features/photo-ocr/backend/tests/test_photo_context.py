from app.agents.photo_context import context_verdict
from app.providers.city import CityTransit
from app.providers.scene_context import context_clues, resolve_clues


def word(text, x):
    return dict(t=text, x=x, y=8, w=20*len(text), h=24, score=.98)


def test_door_direction_does_not_turn_current_station_into_next_station():
    city=CityTransit()
    clues=context_clues(city,[word('이번역',0),word('시',68),word('청',99),word('내리실문',139),word('→',223)])
    assert not clues['next'] and clues['display']=={'시청'}
    # A separate line separates the door text from the spaced station name.
    words=[word('이번역',0),word('시',68),word('청',99),{**word('내리실문',0),'y':50}]
    evidence=resolve_clues(context_clues(city,words))
    assert evidence=={'_placeSign':'display','current':'시청'}


def test_circle_verdict_changes_with_route_and_excludes_branch():
    city=CityTransit()
    step={'fromKo':'신당','nextKo':'상왕십리','linesKo':['2호선']}
    photo={'_loop':'outer'}
    assert context_verdict(city,step,photo,True)['status']=='directionMismatch'
    assert context_verdict(city,{**step,'nextKo':'동대문역사문화공원'},photo,True)['status']=='match'
    assert context_verdict(city,{**step,'fromKo':'성수','nextKo':'용답'},photo,True) is None


def test_a_landmark_in_a_map_and_advertising_do_not_imply_direction():
    city=CityTransit()
    assert not resolve_clues(context_clues(city,[word('신당',0),word('상왕십리',75)]))
    evidence=resolve_clues(context_clues(city,[word('현위치',0),word('신당',70)]))
    assert evidence=={'_placeSign':'map','current':'신당'}
    result=context_verdict(city,{'fromKo':'신당','nextKo':'상왕십리','toKo':'성수'},evidence,True)
    assert result['status']=='placeMatch'

def test_scrambled_led_ocr_order_uses_printed_row():
    from app.providers.scene_context import scoped_labels
    observed=[word('이번',0),word('신당',77),word('역',46),
              {**word('상왕십리',135),'y':49},{**word('다음',0),'y':50},{**word('정차역',52),'y':51}]
    assert scoped_labels(CityTransit(),observed)=={'current':'신당','next':'상왕십리'}
