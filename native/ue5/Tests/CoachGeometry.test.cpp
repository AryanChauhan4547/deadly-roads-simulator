#include "CoachGeometry.h"
#include <iterator>
#include <string_view>

using DeadlyRoads::Coach::Wheels;

static_assert(std::size(Wheels) == 4);
static_assert(std::string_view(Wheels[0].BoneName) == "wheel_fl");
static_assert(std::string_view(Wheels[1].BoneName) == "wheel_fr");
static_assert(std::string_view(Wheels[2].BoneName) == "wheel_rl");
static_assert(std::string_view(Wheels[3].BoneName) == "wheel_rr");
static_assert(Wheels[0].ForwardCm == 265 && Wheels[2].ForwardCm == -265);
static_assert(Wheels[0].ForwardCm - Wheels[2].ForwardCm == DeadlyRoads::Coach::WheelbaseCm);
static_assert(Wheels[0].RightCm == -102 && Wheels[1].RightCm == 102);
static_assert(Wheels[2].RightCm == -102 && Wheels[3].RightCm == 102);
static_assert(Wheels[0].UpCm == 52 && Wheels[2].UpCm == 52);
static_assert(Wheels[0].RadiusCm == 52 && Wheels[1].RadiusCm == 52 &&
              Wheels[2].RadiusCm == 52 && Wheels[3].RadiusCm == 52);
static_assert(Wheels[0].WidthCm == 32 && Wheels[2].WidthCm == 44);
static_assert(Wheels[0].bSteers && Wheels[1].bSteers && !Wheels[2].bSteers && !Wheels[3].bSteers);
static_assert(Wheels[0].bDriven && Wheels[1].bDriven && Wheels[2].bDriven && Wheels[3].bDriven);
static_assert(!Wheels[0].bDualTires && Wheels[2].bDualTires);
static_assert(Wheels[0].SpringNPerM == 144000 && Wheels[2].DamperNsPerM == 16400);
static_assert(DeadlyRoads::Coach::CurbMassKg == 11200);
static_assert(DeadlyRoads::Coach::BodyWidthCm == 248 && DeadlyRoads::Coach::BodyHeightCm == 320);

int main() { return 0; }
