#include "DeadlyRoadsCoachPawn.h"

#include "CoachGeometry.h"
#include "Components/SkeletalMeshComponent.h"
#include "Engine/SkeletalMesh.h"
#include "PhysicsEngine/AggregateGeom.h"
#include "PhysicsEngine/PhysicsAsset.h"
#include "PhysicsEngine/SkeletalBodySetup.h"
#include "ReferenceSkeleton.h"

namespace
{
using namespace DeadlyRoads::Coach;
constexpr double CenterToleranceCm = 2.0;
constexpr double BasisDotLimit = 0.995;
constexpr float PrototypeFrontSteerDeg = 35.52f; // Source bus low-speed max: 0.62 radians.

void InitWheel(UChaosVehicleWheel& Wheel, const FWheelGeometry& Geometry)
{
    Wheel.WheelRadius = static_cast<float>(Geometry.RadiusCm);
    Wheel.WheelWidth = static_cast<float>(Geometry.WidthCm);
    Wheel.AxleType = Geometry.bSteers ? EAxleType::Front : EAxleType::Rear;
    Wheel.bAffectedBySteering = Geometry.bSteers;
    Wheel.bAffectedByEngine = Geometry.bDriven;
    Wheel.bAffectedByBrake = true;
    Wheel.bAffectedByHandbrake = !Geometry.bSteers;
    Wheel.MaxSteerAngle = Geometry.bSteers ? PrototypeFrontSteerDeg : 0.0f;
}

FTransform ComponentRefPose(const FReferenceSkeleton& Reference, int32 Index)
{
    const TArray<FTransform>& Pose = Reference.GetRawRefBonePose();
    FTransform Result = Pose[Index];
    for (int32 Parent = Reference.GetParentIndex(Index); Parent != INDEX_NONE; Parent = Reference.GetParentIndex(Parent))
    {
        Result = Result * Pose[Parent];
    }
    return Result;
}

bool HasCanonicalAxes(const FTransform& Pose)
{
    return FVector::DotProduct(Pose.GetUnitAxis(EAxis::X), FVector::ForwardVector) >= BasisDotLimit
        && FVector::DotProduct(Pose.GetUnitAxis(EAxis::Z), FVector::UpVector) >= BasisDotLimit
        && Pose.GetScale3D().Equals(FVector::OneVector, 0.01);
}
}

UDeadlyRoadsFrontWheel::UDeadlyRoadsFrontWheel()
{
    InitWheel(*this, DeadlyRoads::Coach::Wheels[0]);
}

UDeadlyRoadsRearWheel::UDeadlyRoadsRearWheel()
{
    InitWheel(*this, DeadlyRoads::Coach::Wheels[2]);
}

UDeadlyRoadsCoachMovement::UDeadlyRoadsCoachMovement(const FObjectInitializer& ObjectInitializer)
    : Super(ObjectInitializer)
{
    using namespace DeadlyRoads::Coach;
    Mass = static_cast<float>(CurbMassKg);
    ChassisWidth = static_cast<float>(BodyWidthCm);
    ChassisHeight = static_cast<float>(BodyHeightCm);
    DifferentialSetup.DifferentialType = EVehicleDifferential::AllWheelDrive;
    bReverseAsBrake = false;
    bThrottleAsBrake = false;
    constexpr int32 WheelCount = static_cast<int32>(UE_ARRAY_COUNT(DeadlyRoads::Coach::Wheels));
    WheelSetups.SetNum(WheelCount);
    for (int32 Slot = 0; Slot < WheelCount; ++Slot)
    {
        const FWheelGeometry& Geometry = DeadlyRoads::Coach::Wheels[Slot];
        FChaosWheelSetup& Setup = WheelSetups[Slot];
        Setup.BoneName = FName(UTF8_TO_TCHAR(Geometry.BoneName));
        Setup.WheelClass = Geometry.bSteers ? UDeadlyRoadsFrontWheel::StaticClass() : UDeadlyRoadsRearWheel::StaticClass();
        Setup.AdditionalOffset = FVector::ZeroVector;
    }
}

bool UDeadlyRoadsCoachMovement::ValidateCoachBinding(FString& Reason) const
{
    using namespace DeadlyRoads::Coach;
    Reason.Reset();
    const USkeletalMeshComponent* SkeletalComponent = Cast<USkeletalMeshComponent>(UpdatedComponent);
    const USkeletalMesh* Mesh = SkeletalComponent ? SkeletalComponent->GetSkeletalMeshAsset() : nullptr;
    const UPhysicsAsset* Physics = SkeletalComponent ? SkeletalComponent->GetPhysicsAsset() : nullptr;
    if (!Mesh || !Physics)
    {
        Reason = TEXT("Assign the authored coach Skeletal Mesh and dedicated Physics Asset. A visual GLB is not a vehicle rig.");
        return false;
    }
    const FReferenceSkeleton& Reference = Mesh->GetRefSkeleton();
    if (Reference.GetRawBoneNum() < 5 || !HasCanonicalAxes(Reference.GetRawRefBonePose()[0])
        || !Reference.GetRawRefBonePose()[0].GetTranslation().IsNearlyZero(CenterToleranceCm)
        || !SkeletalComponent->GetComponentTransform().GetScale3D().Equals(FVector::OneVector, 0.01))
    {
        Reason = TEXT("No unit-scale +X/+Z coach root at its ground reference.");
        return false;
    }
    const int32 BodyIndex = Physics->FindBodyIndex(Reference.GetBoneName(0));
    const USkeletalBodySetup* ChassisBody = Physics->SkeletalBodySetups.IsValidIndex(BodyIndex)
        ? Physics->SkeletalBodySetups[BodyIndex].Get() : nullptr;
    if (!ChassisBody || ChassisBody->AggGeom.GetElementCount() == 0)
    {
        Reason = TEXT("The original coach root needs a dedicated chassis body with simple collision geometry.");
        return false;
    }
    if (DifferentialSetup.DifferentialType != EVehicleDifferential::AllWheelDrive || bReverseAsBrake || bThrottleAsBrake)
    {
        Reason = TEXT("Retain the original AWD and independent brake, throttle and reverse selection.");
        return false;
    }
    if (WheelSetups.Num() != static_cast<int32>(UE_ARRAY_COUNT(DeadlyRoads::Coach::Wheels)))
    {
        Reason = TEXT("Expected four wheel slots in FL, FR, RL, RR order.");
        return false;
    }
    for (int32 Index = 0; Index < WheelSetups.Num(); ++Index)
    {
        const FWheelGeometry& Spec = DeadlyRoads::Coach::Wheels[Index];
        const FName BoneName(UTF8_TO_TCHAR(Spec.BoneName));
        const FChaosWheelSetup& Slot = WheelSetups[Index];
        const UChaosVehicleWheel* Wheel = Slot.WheelClass.GetDefaultObject();
        const int32 Bone = Reference.FindRawBoneIndex(BoneName);
        if (Bone == INDEX_NONE || Bone == 0 || Slot.BoneName != BoneName || !Wheel || !Slot.AdditionalOffset.IsNearlyZero()
            || !FMath::IsNearlyEqual(static_cast<double>(Wheel->WheelRadius), Spec.RadiusCm, 0.1)
            || !FMath::IsNearlyEqual(static_cast<double>(Wheel->WheelWidth), Spec.WidthCm, 0.1)
            || Wheel->AxleType != (Spec.bSteers ? EAxleType::Front : EAxleType::Rear)
            || Wheel->bAffectedBySteering != Spec.bSteers || Wheel->bAffectedByEngine != Spec.bDriven || !Wheel->bAffectedByBrake)
        {
            Reason = FString::Printf(TEXT("Wheel slot %d lacks its canonical separate wheel binding (%s)."), Index, *BoneName.ToString());
            return false;
        }
        const FVector Expected(Spec.ForwardCm, Spec.RightCm, Spec.UpCm);
        const FTransform Rest = ComponentRefPose(Reference, Bone);
        if (!Rest.GetTranslation().Equals(Expected, CenterToleranceCm) || !HasCanonicalAxes(Rest))
        {
            Reason = FString::Printf(TEXT("Wheel %s is not centered/aligned to the original axle reference."), *BoneName.ToString());
            return false;
        }
    }
    return true;
}

bool UDeadlyRoadsCoachMovement::CanCreateVehicle()
{
    if (!bEnableAuthoredCoachPhysics)
    {
        return false;
    }
    FString Reason;
    if (!ValidateCoachBinding(Reason) || !Super::CanCreateVehicle())
    {
        if (Reason.IsEmpty()) Reason = TEXT("The Unreal Chaos readiness check rejected the coach.");
        if (LastBindingFailure != Reason)
        {
            UE_LOG(LogTemp, Warning, TEXT("Deadly Roads coach not enabled: %s"), *Reason);
            LastBindingFailure = Reason;
        }
        return false;
    }
    LastBindingFailure.Reset();
    return true;
}

ADeadlyRoadsCoachPawn::ADeadlyRoadsCoachPawn(const FObjectInitializer& ObjectInitializer)
    : Super(ObjectInitializer.SetDefaultSubobjectClass<UDeadlyRoadsCoachMovement>(VehicleMovementComponentName))
{
    AutoPossessPlayer = EAutoReceiveInput::Disabled;
    AutoPossessAI = EAutoPossessAI::Disabled;
}
