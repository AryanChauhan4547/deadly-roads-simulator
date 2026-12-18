#pragma once

#include "CoreMinimal.h"
#include "ChaosVehicleWheel.h"
#include "ChaosWheeledVehicleMovementComponent.h"
#include "WheeledVehiclePawn.h"
#include "DeadlyRoadsCoachPawn.generated.h"

UCLASS()
class DEADLYROADSRUNTIME_API UDeadlyRoadsFrontWheel : public UChaosVehicleWheel
{
    GENERATED_BODY()
public:
    UDeadlyRoadsFrontWheel();
};

UCLASS()
class DEADLYROADSRUNTIME_API UDeadlyRoadsRearWheel : public UChaosVehicleWheel
{
    GENERATED_BODY()
public:
    UDeadlyRoadsRearWheel();
};

UCLASS()
class DEADLYROADSRUNTIME_API UDeadlyRoadsCoachMovement : public UChaosWheeledVehicleMovementComponent
{
    GENERATED_BODY()
public:
    explicit UDeadlyRoadsCoachMovement(const FObjectInitializer& ObjectInitializer);

    // Explicitly confirm on an Editor host after tuning engine, collision and wheel assets.
    // Prevents the raw diagnostic pawn from booting a default, uncalibrated simulation.
    UPROPERTY(EditDefaultsOnly, Category="Deadly Roads|Authoring")
    bool bEnableAuthoredCoachPhysics = false;

    UFUNCTION(BlueprintCallable, Category="Deadly Roads|Validation")
    bool ValidateCoachBinding(FString& Reason) const;

    virtual bool CanCreateVehicle() override;

private:
    FString LastBindingFailure;
};

UCLASS(Blueprintable)
class DEADLYROADSRUNTIME_API ADeadlyRoadsCoachPawn : public AWheeledVehiclePawn
{
    GENERATED_BODY()
public:
    explicit ADeadlyRoadsCoachPawn(const FObjectInitializer& ObjectInitializer);
};
